'use client';

import { RenderDefaultCell } from '@payloadcms/ui';
import type { DefaultCellComponentProps } from 'payload';

export function ArticleTitleCell(props: DefaultCellComponentProps) {
  const status = props.rowData._displayStatus ?? props.rowData._status;

  return (
    <div data-lvd-article-status={status}>
      <RenderDefaultCell
        clientProps={props}
        columnIndex={props.columnIndex ?? 0}
        isLinkedColumn={props.link}
      />
    </div>
  );
}
