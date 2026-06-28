import type { ParsedEntry } from '../types';
import styles from './ImportPreview.module.css';

interface ImportPreviewProps {
  entries: ParsedEntry[];
  selected: Set<number>;
  onToggle: (index: number) => void;
  existingKeys: string[];
}

export function ImportPreview({
  entries,
  selected,
  onToggle,
  existingKeys,
}: ImportPreviewProps) {
  const getEntrySummary = (entry: ParsedEntry): { primary: string; secondary: string } => {
    if (entry.type === 'CARD') {
      const title = (entry.data.title as string) || '未知标题';
      return {
        primary: title,
        secondary: `卡片 · ${entry.data.isPublic ? '公开' : '私密'}`,
      };
    }
    const identity = (entry.data.identity as string) || '未知';
    return {
      primary: identity.slice(0, 16),
      secondary: '抽取机会',
    };
  };

  const getEntryKey = (entry: ParsedEntry): string | null => {
    if (entry.type === 'CARD') {
      return (entry.data.publicKey as string) || null;
    }
    return (entry.data.identity as string) || null;
  };

  const isDuplicate = (entry: ParsedEntry): boolean => {
    const key = getEntryKey(entry);
    if (!key) return false;
    return existingKeys.includes(key);
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <span className={styles.count}>
          共 {entries.length} 条记录
        </span>
        <span className={styles.selectedCount}>
          已选 {selected.size} 项
        </span>
      </div>

      <div className={styles.list}>
        {entries.map((entry, index) => {
          const dup = isDuplicate(entry);
          const isSelected = selected.has(index);
          const summary = getEntrySummary(entry);

          return (
            <label
              key={index}
              className={`${styles.item} ${isSelected ? styles.itemSelected : ''} ${dup ? styles.itemDuplicate : ''}`}
            >
              <input
                type="checkbox"
                className={styles.checkbox}
                checked={isSelected}
                onChange={() => !dup && onToggle(index)}
                disabled={dup}
              />
              <div className={styles.checkmark} aria-hidden="true">
                {isSelected && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
              </div>
              <div className={styles.itemBody}>
                <span className={styles.itemPrimary}>{summary.primary}</span>
                <span className={styles.itemSecondary}>{summary.secondary}</span>
              </div>
              {dup && (
                <span className={styles.dupTag}>已存在</span>
              )}
            </label>
          );
        })}
      </div>
    </div>
  );
}
