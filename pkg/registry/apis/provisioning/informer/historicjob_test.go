package informer

import (
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/tools/cache"

	"github.com/grafana/grafana-app-sdk/operator"
	provisioningapis "github.com/grafana/grafana/apps/provisioning/pkg/apis/provisioning/v0alpha1"
	"github.com/grafana/grafana/apps/provisioning/pkg/generated/clientset/versioned/fake"
	"github.com/grafana/grafana/pkg/services/featuremgmt"
	usinformer "github.com/grafana/grafana/pkg/storage/unified/informer"
)

// addRecorder records the names delivered to OnAdd.
type addRecorder struct {
	mu    sync.Mutex
	names []string
}

func (r *addRecorder) OnAdd(obj interface{}, _ bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if m, ok := obj.(metav1.Object); ok {
		r.names = append(r.names, m.GetName())
	}
}
func (r *addRecorder) OnUpdate(_, _ interface{}) {}
func (r *addRecorder) OnDelete(_ interface{})    {}

func (r *addRecorder) got() []string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]string(nil), r.names...)
}

func TestNewHistoricJobDeltaSource_SelectsSource(t *testing.T) {
	client := fake.NewClientset()

	t.Run("NATS off uses API server watch even with flag enabled", func(t *testing.T) {
		featuremgmt.WithEnabledFlags(t, featuremgmt.FlagAppPlatformSdkNatsInformers)
		src, err := NewHistoricJobDeltaSource(t.Context(), false, client, time.Minute)
		require.NoError(t, err)
		require.Implements(t, (*cache.SharedIndexInformer)(nil), src)
	})

	t.Run("flag off uses Grafana periodic lister", func(t *testing.T) {
		featuremgmt.WithDisabledFlags(t, featuremgmt.FlagAppPlatformSdkNatsInformers)
		src, err := NewHistoricJobDeltaSource(t.Context(), true, client, time.Minute)
		require.NoError(t, err)
		require.IsType(t, &usinformer.CachelessPeriodicInformer{}, src)
	})

	t.Run("flag on uses SDK periodic lister", func(t *testing.T) {
		featuremgmt.WithEnabledFlags(t, featuremgmt.FlagAppPlatformSdkNatsInformers)
		src, err := NewHistoricJobDeltaSource(t.Context(), true, client, time.Minute)
		require.NoError(t, err)
		require.IsType(t, &operator.InformerDeltaSource{}, src)
	})
}

// TestNewHistoricJobPeriodicInformer_ListsFromClient verifies the NATS-mode source reads
// historic jobs through the provisioning client.
func TestNewHistoricJobPeriodicInformer_ListsFromClient(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		client := fake.NewClientset(
			&provisioningapis.HistoricJob{ObjectMeta: metav1.ObjectMeta{Namespace: "ns", Name: "old"}},
		)

		src := NewHistoricJobPeriodicInformer(client, "", time.Hour)
		h := &addRecorder{}
		_, err := src.AddEventHandler(h)
		require.NoError(t, err)

		stop := make(chan struct{})
		defer close(stop)
		go src.Run(stop)

		// Finish the initial client list and deliver its historic job to the handler.
		synctest.Wait()

		assert.ElementsMatch(t, []string{"old"}, h.got())
	})
}
