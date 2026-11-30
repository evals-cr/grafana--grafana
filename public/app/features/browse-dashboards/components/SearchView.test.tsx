import { act, render, screen, waitFor, within } from 'test/test-utils';

import { applyFieldOverrides, arrayToDataFrame, createTheme, DataFrameView } from '@grafana/data';
import { ManagerKind } from 'app/features/apiserver/types';
import { type DashboardQueryResult, type QueryResponse } from 'app/features/search/service/types';
import { appendFrame } from 'app/features/search/service/utils';
import { initialState, SearchStateManager } from 'app/features/search/state/SearchStateManager';
import { configureStore } from 'app/store/configureStore';

import { setItemSelectionState } from '../state/slice';

import { SearchView } from './SearchView';

type Hit = Pick<DashboardQueryResult, 'kind' | 'uid' | 'managedBy'>;

const pluginDashboard: Hit = { kind: 'dashboard', uid: 'plugin-dashboard', managedBy: ManagerKind.Plugin };
const pluginFolder: Hit = { kind: 'folder', uid: 'plugin-folder', managedBy: { kind: 'plugin', id: 'my-app' } };
const repoFolder: Hit = { kind: 'folder', uid: 'repo-folder', managedBy: ManagerKind.Repo };

function resultsFrame(hits: Hit[]) {
  const data = arrayToDataFrame(hits.map((hit) => ({ ...hit, name: hit.uid, tags: [] })));
  return applyFieldOverrides({
    data: [data],
    fieldConfig: { defaults: {}, overrides: [] },
    replaceVariables: (value) => value,
    theme: createTheme(),
  })[0];
}

async function setup(firstPage: Hit[], nextPage: Hit[] = [], store = configureStore()) {
  const frame = resultsFrame(firstPage);
  const totalRows = firstPage.length + nextPage.length;
  const result: QueryResponse = {
    view: new DataFrameView(frame),
    totalRows,
    isItemLoaded: (index) => index < frame.length,
    loadMoreItems: async () => {
      if (frame.length < totalRows) {
        appendFrame(frame, resultsFrame(nextPage));
      }
    },
  };
  const searchState = { ...initialState, query: 'folder', result };
  const { user } = await act(async () =>
    render(
      <SearchView
        width={800}
        height={500}
        permissions={{ canEditFolders: true, canEditDashboards: true }}
        searchState={searchState}
        searchStateManager={new SearchStateManager(searchState)}
      />,
      { store }
    )
  );
  return { user, store };
}

describe('filtered dashboard selection', () => {
  it('disables the plugin folder row and selects only editable results with the header', async () => {
    const { user, store } = await setup([pluginFolder, repoFolder, pluginDashboard]);
    const row = await screen.findByRole('row', { name: /plugin-folder/ });
    const checkbox = within(row).getByRole('checkbox');
    expect(checkbox).toBeDisabled();

    const header = within(screen.getByRole('columnheader', { name: '' })).getByRole('checkbox');
    await user.click(header);

    expect(store.getState().browseDashboards.selectedItems.folder).toEqual({ 'repo-folder': true });
    expect(store.getState().browseDashboards.selectedItems.dashboard).toEqual({ 'plugin-dashboard': true });
    expect(within(screen.getByRole('columnheader', { name: '' })).getByRole('checkbox')).toBeChecked();
    await user.hover(screen.getByRole('checkbox', { name: 'Select' }));
    expect(await screen.findByText('This resource is managed externally and is read-only')).toBeVisible();
  });

  it('leaves select-all unchecked and disabled when every search result is a locked folder', async () => {
    await setup([pluginFolder]);
    const header = within(screen.getByRole('columnheader', { name: '' })).getByRole('checkbox');

    expect(header).toBeDisabled();
    expect(header).not.toBeChecked();
  });

  it('skips locked folders when extending selection to a newly loaded page', async () => {
    const store = configureStore();
    store.dispatch(setItemSelectionState({ item: { kind: 'dashboard', uid: pluginDashboard.uid }, isSelected: true }));
    await setup([pluginDashboard], [{ ...pluginFolder, managedBy: ManagerKind.Plugin }, repoFolder], store);

    await waitFor(() =>
      expect(store.getState().browseDashboards.selectedItems.folder).toEqual({ 'repo-folder': true })
    );
  });
});
