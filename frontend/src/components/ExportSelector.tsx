import { useState } from 'react';
import { shortIdentity } from '../utils/format';
import styles from './ExportSelector.module.css';

interface ExportSelectorProps {
  cards: Array<{ publicKey: string; title: string }>;
  chances: Array<{ identity: string }>;
  selectedCards: Set<string>;
  selectedChances: Set<string>;
  onToggleCard: (key: string) => void;
  onToggleChance: (identity: string) => void;
  onSelectAll: () => void;
  onDeselectAll: () => void;
}

type Tab = 'cards' | 'chances';

export function ExportSelector({
  cards,
  chances,
  selectedCards,
  selectedChances,
  onToggleCard,
  onToggleChance,
  onSelectAll,
  onDeselectAll,
}: ExportSelectorProps) {
  const [activeTab, setActiveTab] = useState<Tab>('cards');

  const totalSelected = selectedCards.size + selectedChances.size;
  const totalItems = cards.length + chances.length;

  return (
    <div className={styles.container}>
      {/* Tabs */}
      <div className={styles.tabs} role="tablist">
        <button
          className={`${styles.tab} ${activeTab === 'cards' ? styles.tabActive : ''}`}
          onClick={() => setActiveTab('cards')}
          role="tab"
          aria-selected={activeTab === 'cards'}
        >
          卡片 ({cards.length})
        </button>
        <button
          className={`${styles.tab} ${activeTab === 'chances' ? styles.tabActive : ''}`}
          onClick={() => setActiveTab('chances')}
          role="tab"
          aria-selected={activeTab === 'chances'}
        >
          机会 ({chances.length})
        </button>
      </div>

      {/* Controls */}
      <div className={styles.controls}>
        <span className={styles.selectedInfo}>
          已选 {totalSelected}/{totalItems} 项
        </span>
        <div className={styles.selectActions}>
          <button className={styles.selectBtn} onClick={onSelectAll}>
            全选
          </button>
          <button className={styles.selectBtn} onClick={onDeselectAll}>
            取消全选
          </button>
        </div>
      </div>

      {/* Card List */}
      {activeTab === 'cards' && (
        <div className={styles.list}>
          {cards.length === 0 ? (
            <p className={styles.empty}>没有可导出的卡片</p>
          ) : (
            cards.map((card) => {
              const isSelected = selectedCards.has(card.publicKey);
              return (
                <label
                  key={card.publicKey}
                  className={`${styles.item} ${isSelected ? styles.itemSelected : ''}`}
                >
                  <input
                    type="checkbox"
                    className={styles.checkbox}
                    checked={isSelected}
                    onChange={() => onToggleCard(card.publicKey)}
                  />
                  <div className={styles.checkmark} aria-hidden="true">
                    {isSelected && (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </div>
                  <div className={styles.itemBody}>
                    <span className={styles.itemTitle}>{card.title}</span>
                    <span className={styles.itemSub}>
                      {shortIdentity(card.publicKey, 12)}
                    </span>
                  </div>
                </label>
              );
            })
          )}
        </div>
      )}

      {/* Chance List */}
      {activeTab === 'chances' && (
        <div className={styles.list}>
          {chances.length === 0 ? (
            <p className={styles.empty}>没有可导出的机会</p>
          ) : (
            chances.map((chance) => {
              const isSelected = selectedChances.has(chance.identity);
              return (
                <label
                  key={chance.identity}
                  className={`${styles.item} ${isSelected ? styles.itemSelected : ''}`}
                >
                  <input
                    type="checkbox"
                    className={styles.checkbox}
                    checked={isSelected}
                    onChange={() => onToggleChance(chance.identity)}
                  />
                  <div className={styles.checkmark} aria-hidden="true">
                    {isSelected && (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </div>
                  <div className={styles.itemBody}>
                    <span className={styles.itemTitle}>
                      {shortIdentity(chance.identity, 20)}
                    </span>
                    <span className={styles.itemSub}>抽取机会</span>
                  </div>
                </label>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
