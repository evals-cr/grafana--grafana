import { t } from '@grafana/i18n';
import { Checkbox, Tooltip } from '@grafana/ui';

import { getManagedReadOnlyTooltip } from '../utils/tooltip';

export function ReadOnlyManagedFolderCheckbox() {
  return (
    <Tooltip content={getManagedReadOnlyTooltip()}>
      <span>
        <Checkbox
          disabled
          value={false}
          aria-label={t('browse-dashboards.dashboards-tree.select-checkbox', 'Select')}
        />
      </span>
    </Tooltip>
  );
}
