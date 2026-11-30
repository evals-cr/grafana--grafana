package informer

import (
	"context"
	"time"

	"github.com/open-feature/go-sdk/openfeature"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"

	"github.com/grafana/grafana-app-sdk/operator"
	"github.com/grafana/grafana-app-sdk/resource"
	provisioningapis "github.com/grafana/grafana/apps/provisioning/pkg/apis/provisioning/v0alpha1"
	versioned "github.com/grafana/grafana/apps/provisioning/pkg/generated/clientset/versioned"
	informers "github.com/grafana/grafana/apps/provisioning/pkg/generated/informers/externalversions"
	"github.com/grafana/grafana/pkg/services/featuremgmt"
	usinformer "github.com/grafana/grafana/pkg/storage/unified/informer"
)

// NewHistoricJobDeltaSource feeds the age-based cleaner. With NATS disabled,
// an API-server watch fills a cache that is replayed on each resync. With NATS
// enabled, cleanup uses scheduled LISTs. The SDK informer replaces Grafana's
// periodic lister when appPlatform.sdkNatsInformers is enabled.
//
// The standalone jobs operator uses the deployment's NATS setting because it
// runs without a subscriber.
func NewHistoricJobDeltaSource(ctx context.Context, natsEnabled bool, client versioned.Interface, resync time.Duration) (DeltaSource, error) {
	if !natsEnabled {
		return informers.NewSharedInformerFactory(client, resync).Provisioning().V0alpha1().HistoricJobs().Informer(), nil
	}
	if openfeature.NewDefaultClient().Boolean(ctx, featuremgmt.FlagAppPlatformSdkNatsInformers, false, openfeature.TransactionContext(ctx)) {
		return newSDKHistoricJobPeriodicInformer(client, resync)
	}
	return NewHistoricJobPeriodicInformer(client, "", resync), nil
}

func newSDKHistoricJobPeriodicInformer(client versioned.Interface, resync time.Duration) (DeltaSource, error) {
	info := provisioningapis.HistoricJobResourceInfo
	gvk := info.GroupVersionKind()
	kind := resource.Kind{Schema: resource.NewSimpleSchema(
		gvk.Group, gvk.Version, resource.NewWrappedObject(&provisioningapis.HistoricJob{}), &resource.UntypedList{},
		resource.WithKind(gvk.Kind), resource.WithPlural(info.GroupVersionResource().Resource),
	)}
	lister, err := operator.NewPagedIdentityLister(kind, operator.PageFunc(historicJobPage(client, "")), 0)
	if err != nil {
		return nil, err
	}
	informer, err := operator.NewIdentityPeriodicInformer(kind, lister, operator.PeriodicInformerOptions{ResyncInterval: resync})
	if err != nil {
		return nil, err
	}
	return operator.NewDeltaSource(informer), nil
}

// NewHistoricJobPeriodicInformer builds the NATS-mode historic-job source: a
// periodic lister that re-lists historic jobs every resync and delivers each one
// so the handler can act on its age. namespace scopes the list (empty lists every
// namespace).
func NewHistoricJobPeriodicInformer(client versioned.Interface, namespace string, resync time.Duration) *usinformer.CachelessPeriodicInformer {
	page := historicJobPage(client, namespace)
	// The periodic informer has no live subscription and so no re-list/live race
	// to reconcile; discard the list resource version.
	list := func(ctx context.Context) ([]runtime.Object, error) {
		objs, _, err := listAllPages(ctx, page)
		return objs, err
	}
	return usinformer.NewCachelessPeriodicInformer(provisioningapis.HistoricJobResourceInfo.GroupVersionResource().Resource, resync, list)
}

// Use the typed LIST because the cleaner needs each job's creation timestamp.
func historicJobPage(client versioned.Interface, namespace string) pageFunc {
	jobs := client.ProvisioningV0alpha1().HistoricJobs(namespace)
	return func(ctx context.Context, opts metav1.ListOptions) (runtime.Object, error) {
		return jobs.List(ctx, opts)
	}
}
