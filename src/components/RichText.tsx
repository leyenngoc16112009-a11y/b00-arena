import React, { useMemo } from 'react';
import { splitTextTables, type TextTable } from '../utils/textTables';
import { MathText } from './MathText';

const TableView: React.FC<{ table: TextTable }> = ({ table }) => {
  const renderRows = (rows: TextTable['rows'], Cell: 'th' | 'td') =>
    rows.map((row, r) => (
      <tr key={r}>
        {row.map((cell, c) => (
          <Cell
            key={c}
            rowSpan={cell.rowSpan > 1 ? cell.rowSpan : undefined}
            colSpan={cell.colSpan > 1 ? cell.colSpan : undefined}
            className={`border border-line-strong px-3 py-2 min-w-[4.5rem] align-middle whitespace-pre-line ${
              Cell === 'th' ? 'bg-sunken text-center font-semibold' : 'text-center first:text-left'
            }`}
          >
            <MathText text={cell.text} />
          </Cell>
        ))}
      </tr>
    ));
  return (
    <div
      role="group"
      aria-label="Bảng số liệu"
      tabIndex={0}
      className="my-3 max-w-full overflow-x-auto"
    >
      <table className="w-full border-collapse bg-surface text-base font-normal leading-[1.5] text-ink">
        {table.headRows > 0 && (
          <thead>{renderRows(table.rows.slice(0, table.headRows), 'th')}</thead>
        )}
        <tbody>{renderRows(table.rows.slice(table.headRows), 'td')}</tbody>
      </table>
    </div>
  );
};

interface RichTextProps {
  text: string;
  /** Thẻ của đoạn chữ đầu tiên; các đoạn sau bảng dùng `div`. */
  as?: 'h2' | 'div';
  /** Áp cho các đoạn chữ, không áp cho bảng. */
  textClassName?: string;
}

/** Chữ của đề có thể kèm bảng `ô | ô`; phần chữ và công thức vẫn do MathText dựng. */
export const RichText: React.FC<RichTextProps> = React.memo(
  ({ text, as = 'div', textClassName = '' }) => {
    const blocks = useMemo(() => splitTextTables(text), [text]);
    return (
      <>
        {blocks.map((block, i) => {
          if (block.type === 'table') return <TableView key={i} table={block.table} />;
          const Tag = i === 0 ? as : 'div';
          return (
            <Tag key={i} className={`whitespace-pre-line ${textClassName}`}>
              <MathText text={block.text} />
            </Tag>
          );
        })}
      </>
    );
  }
);

RichText.displayName = 'RichText';
