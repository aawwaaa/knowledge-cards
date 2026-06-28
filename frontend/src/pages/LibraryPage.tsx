import { useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCardStore } from '../stores/useCardStore';
import { shortIdentity } from '../utils/format';
import { ROUTES } from '../utils/constants';
import { generateExportContent } from '../utils/parser';
import styles from './LibraryPage.module.css';

export function LibraryPage() {
  const navigate = useNavigate();
  const drawChances = useCardStore((s) => s.drawChances);
  const cardsUploaded = useCardStore((s) => s.cardsUploaded);
  const cardsDrawn = useCardStore((s) => s.cardsDrawn);

  const [managementMode, setManagementMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [uploadedOpen, setUploadedOpen] = useState(true);
  const [drawnOpen, setDrawnOpen] = useState(true);
  const [chancesOpen, setChancesOpen] = useState(true);

  const unusedChances = useMemo(
    () => drawChances.filter((c) => !c.used),
    [drawChances]
  );

  const allKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const c of unusedChances) keys.add(c.identity);
    for (const c of cardsUploaded) keys.add(c.publicKey);
    for (const c of cardsDrawn) keys.add(c.publicKey);
    return keys;
  }, [unusedChances, cardsUploaded, cardsDrawn]);

  const toggleManagement = useCallback(() => {
    setManagementMode((prev) => {
      if (prev) setSelectedKeys(new Set());
      return !prev;
    });
  }, []);

  const toggleSelected = useCallback((key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const handleDeleteSelected = useCallback(() => {
    const count = selectedKeys.size;
    if (count === 0) return;
    if (!window.confirm(`确定从本地移除选中的 ${count} 个项目吗？`)) return;
    useCardStore.setState((state) => ({
      cardsUploaded: state.cardsUploaded.filter((c) => !selectedKeys.has(c.publicKey)),
      cardsDrawn: state.cardsDrawn.filter((c) => !selectedKeys.has(c.publicKey)),
      drawChances: state.drawChances.filter((c) => !selectedKeys.has(c.identity)),
    }));
    setSelectedKeys(new Set());
  }, [selectedKeys]);

  const handleExportSelected = useCallback(() => {
    const state = useCardStore.getState();
    const selectedCards = [
      ...state.cardsUploaded.filter((c) => selectedKeys.has(c.publicKey)),
      ...state.cardsDrawn.filter((c) => selectedKeys.has(c.publicKey)),
    ];
    const selectedChances = state.drawChances.filter(
      (c) => !c.used && selectedKeys.has(c.identity)
    );
    const content = generateExportContent(selectedCards, selectedChances);
    if (!content) return;

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `knowledge-cards-export-${Date.now()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [selectedKeys]);

  const handleSelectAll = useCallback(() => {
    if (selectedKeys.size === allKeys.size) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(allKeys));
    }
  }, [selectedKeys, allKeys]);

  const handleCardClick = useCallback((publicKey: string) => {
    if (managementMode) return;
    navigate(ROUTES.CARD_VIEW.replace(':publicKey', publicKey));
  }, [managementMode, navigate]);

  return (
    <div className={styles.page}>
      {/* Top Actions: Import + Management */}
      <div className={styles.topActions}>
        <button
          className={styles.importBtn}
          onClick={() => navigate('/import')}
        >
          导入
        </button>
        <button
          className={`${styles.managementToggle} ${managementMode ? styles.managementToggleActive : ''}`}
          onClick={toggleManagement}
        >
          {managementMode ? '退出管理' : '管理'}
        </button>
      </div>

      {/* Management Bar */}
      {managementMode && (
        <div className={styles.managementBar}>
          <span className={styles.managementInfo}>
            已选 {selectedKeys.size} 张
          </span>
          <div className={styles.managementActions}>
            <button className={styles.selectAllBtn} onClick={handleSelectAll}>
              {selectedKeys.size === allKeys.size ? '取消全选' : '全选'}
            </button>
            {selectedKeys.size > 0 && (
              <>
                <button className={styles.managementBtnExport} onClick={handleExportSelected}>
                  导出选中
                </button>
                <button className={styles.managementBtn} onClick={handleDeleteSelected}>
                  删除选中
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Accordion Section 1: Chances */}
      <div className={styles.accordion}>
        <button
          className={styles.accordionHeader}
          onClick={() => setChancesOpen((p) => !p)}
          aria-expanded={chancesOpen}
        >
          <span className={styles.accordionTitle}>抽卡机会</span>
          <span className={styles.accordionCount}>{unusedChances.length}</span>
          <span className={`${styles.triangle} ${chancesOpen ? styles.triangleOpen : ''}`}>▶</span>
        </button>
        {chancesOpen && (
          <div className={styles.accordionContent}>
            {unusedChances.length > 0 ? (
              <div className={styles.chanceBalls}>
                {unusedChances.map((chance) => (
                  <div key={chance.identity} className={styles.chanceBallWrapper}>
                    {managementMode && (
                      <input
                        type="checkbox"
                        className={styles.chanceCheckbox}
                        checked={selectedKeys.has(chance.identity)}
                        onChange={() => toggleSelected(chance.identity)}
                        onClick={(e) => e.stopPropagation()}
                      />
                    )}
                    <div className={styles.chanceBall} title={shortIdentity(chance.identity, 8)}>
                      <div className={styles.chanceBallInner} />
                    </div>
                    <span className={styles.chanceTooltip}>
                      {shortIdentity(chance.identity, 8)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className={styles.emptyText}>暂无抽卡机会</p>
            )}
          </div>
        )}
      </div>

      {/* Accordion Section 2: Uploaded Cards */}
      <div className={styles.accordion}>
        <button
          className={styles.accordionHeader}
          onClick={() => setUploadedOpen((p) => !p)}
          aria-expanded={uploadedOpen}
        >
          <span className={styles.accordionTitle}>已上传卡片</span>
          <span className={styles.accordionCount}>{cardsUploaded.length}</span>
          <span className={`${styles.triangle} ${uploadedOpen ? styles.triangleOpen : ''}`}>▶</span>
        </button>
        {uploadedOpen && (
          <div className={styles.accordionContent}>
            {cardsUploaded.length > 0 ? (
              <div className={styles.cardGrid}>
                {cardsUploaded.map((card) => (
                  <div
                    key={card.publicKey}
                    className={styles.cardThumb}
                    onClick={() => handleCardClick(card.publicKey)}
                    style={{ cursor: managementMode ? 'default' : 'pointer' }}
                  >
                    {managementMode && (
                      <input
                        type="checkbox"
                        className={styles.cardCheckbox}
                        checked={selectedKeys.has(card.publicKey)}
                        onChange={() => toggleSelected(card.publicKey)}
                        onClick={(e) => e.stopPropagation()}
                      />
                    )}
                    <span className={styles.cardThumbTitle}>{card.title || '未命名'}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className={styles.emptyText}>暂无上传卡片</p>
            )}
          </div>
        )}
      </div>

      {/* Accordion Section 3: Drawn Cards */}
      <div className={styles.accordion}>
        <button
          className={styles.accordionHeader}
          onClick={() => setDrawnOpen((p) => !p)}
          aria-expanded={drawnOpen}
        >
          <span className={styles.accordionTitle}>拥有卡片</span>
          <span className={styles.accordionCount}>{cardsDrawn.length}</span>
          <span className={`${styles.triangle} ${drawnOpen ? styles.triangleOpen : ''}`}>▶</span>
        </button>
        {drawnOpen && (
          <div className={styles.accordionContent}>
            {cardsDrawn.length > 0 ? (
              <div className={styles.cardGrid}>
                {cardsDrawn.map((card) => (
                  <div
                    key={card.publicKey}
                    className={`${styles.cardThumb} ${styles.cardThumbDrawn}`}
                    onClick={() => handleCardClick(card.publicKey)}
                    style={{ cursor: managementMode ? 'default' : 'pointer' }}
                  >
                    {managementMode && (
                      <input
                        type="checkbox"
                        className={styles.cardCheckbox}
                        checked={selectedKeys.has(card.publicKey)}
                        onChange={() => toggleSelected(card.publicKey)}
                        onClick={(e) => e.stopPropagation()}
                      />
                    )}
                    <span className={styles.cardThumbTitle}>{card.title || '未命名'}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className={styles.emptyText}>暂未抽取卡片</p>
            )}
          </div>
        )}
      </div>

    </div>
  );
}
