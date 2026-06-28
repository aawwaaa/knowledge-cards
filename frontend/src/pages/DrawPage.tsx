import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { drawCard, ApiError } from '../services/api';
import { useCardStore } from '../stores/useCardStore';
import { LoadingSpinner } from '../components/shared/LoadingSpinner';
import { ErrorMessage } from '../components/shared/ErrorMessage';
import { EmptyState } from '../components/shared/EmptyState';
import { ROUTES, ERROR_MESSAGES, APP_NAME } from '../utils/constants';
import { generateIdentity } from '../services/crypto';
import type { DrawResult } from '../types';
import styles from './DrawPage.module.css';

export function DrawPage() {
  const navigate = useNavigate();
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drawProgress, setDrawProgress] = useState<string | null>(null);

  const drawChances = useCardStore((s) => s.drawChances);
  const results = useCardStore((s) => s.drawResults);
  const drawMode = useCardStore((s) => s.drawMode);
  const setDrawResults = useCardStore((s) => s.setDrawResults);
  const clearDrawResults = useCardStore((s) => s.clearDrawResults);
  const addCardDrawn = useCardStore((s) => s.addCardDrawn);
  const removeDrawChance = useCardStore((s) => s.removeDrawChance);
  const setVisitorAuth = useCardStore((s) => s.setVisitorAuth);
  const getAllOwnedKeys = useCardStore((s) => s.getAllOwnedKeys);

  // Only unused chances
  const unusedChances = drawChances.filter((c) => !c.used);

  useEffect(() => {
    document.title = `${APP_NAME} - 抽取卡片`;
  }, []);

  /** Shared draw logic — returns the draw result or null on failure */
  const executeDraw = useCallback(async (chanceIdentity: string, chanceSignature: string): Promise<DrawResult | null> => {
    const identity = generateIdentity();

    try {
      const res = await drawCard({
        identity,
        chanceIdentity,
        chanceSignature,
        drawnKeys: getAllOwnedKeys(),
      });

      const drawnCard = {
        publicKey: res.card.publicKey,
        privateKey: res.card.privateKey,
        title: res.card.title,
        content: res.card.content,
        byline: res.card.byline || undefined,
        isPublic: false,
        uploaderIdentity: res.card.uploaderIdentity,
        visitorIdentity: res.visitorIdentity,
        visitorSignature: { role: 'visitor' as const, signature: res.visitorSignature },
      };

      addCardDrawn(drawnCard);
      removeDrawChance(chanceIdentity);
      setVisitorAuth(res.visitorIdentity, res.visitorSignature);

      return {
        publicKey: res.card.publicKey,
        title: res.card.title,
        content: res.card.content,
        byline: res.card.byline || undefined,
        uploaderIdentity: res.card.uploaderIdentity,
        isPublic: false,
      };
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'CHANCE_EXPIRED' || err.code === 'INVALID_CHANCE') {
          removeDrawChance(chanceIdentity);
          return null; // caller retries next chance
        } else if (err.code === 'DRAW_POOL_EMPTY') {
          setError(ERROR_MESSAGES.DRAW_POOL_EMPTY);
        } else {
          setError(ERROR_MESSAGES[err.code] || err.message);
        }
      } else {
        setError(ERROR_MESSAGES.NETWORK_ERROR);
      }
      return null; // non-retryable failure
    }
  }, [addCardDrawn, getAllOwnedKeys, removeDrawChance, setVisitorAuth]);

  /** Single draw — uses the first unused chance */
  const handleDraw = useCallback(async () => {
    if (drawing || unusedChances.length === 0) return;

    setDrawing(true);
    setError(null);
    setDrawResults([], 'single');
    setDrawProgress(null);

    const chance = unusedChances[0];
    const card = await executeDraw(chance.identity, chance.signature);

    if (card) {
      setDrawResults([card], 'single');
    } else {
      // expired — try next chance (auto-retry up to 3)
      for (let attempt = 0; attempt < 3; attempt++) {
        const currentChances = useCardStore.getState().drawChances.filter((c) => !c.used);
        if (currentChances.length === 0) {
          setError('所有抽取机会已失效');
          break;
        }
        const nextChance = currentChances[0];
        setDrawProgress('机会已失效，正在尝试下一个...');
        const retryCard = await executeDraw(nextChance.identity, nextChance.signature);
        if (retryCard) {
          setDrawResults([retryCard], 'single');
          break;
        }
      }
    }

    setDrawProgress(null);
    setDrawing(false);
  }, [drawing, unusedChances, executeDraw]);

  /** x10 draw — uses up to 10 chances sequentially */
  const handleDrawX10 = useCallback(async () => {
    if (drawing || unusedChances.length === 0) return;

    setDrawing(true);
    setError(null);
    setDrawResults([], 'x10');
    setDrawProgress(null);

    const maxDraws = Math.min(10, unusedChances.length);
    const collected: DrawResult[] = [];

    for (let i = 0; i < maxDraws; i++) {
      setDrawProgress(`正在抽取第 ${i + 1}/${maxDraws} 张...`);

      const freshChances = useCardStore.getState().drawChances.filter((c) => !c.used);
      if (freshChances.length === 0) break;

      const chance = freshChances[0];
      const card = await executeDraw(chance.identity, chance.signature);

      if (card) {
        collected.push(card);
        setDrawResults([...collected], 'x10');
      }
    }

    setDrawProgress(null);
    setDrawing(false);
  }, [drawing, unusedChances, executeDraw]);

  const handleViewFull = (publicKey: string) => {
    navigate(ROUTES.CARD_VIEW.replace(':publicKey', publicKey));
  };

  const chanceCount = unusedChances.length;

  // ─── No Chances ───
  if (chanceCount === 0 && results.length === 0) {
    return (
      <div className={styles.page}>
        <EmptyState
          icon="🎴"
          title="没有抽取机会"
          description="上传卡片可以获得抽取机会，每张卡片会生成新的机会"
          actionText="去上传卡片"
          onAction={() => navigate(ROUTES.UPLOAD)}
        />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      {/* Chance Counter */}
      <div className={styles.chanceArea}>
        <p className={styles.chanceText}>
          剩余 <span className={styles.chanceNumber}>{chanceCount}</span> 次机会
        </p>
        <div className={styles.drawButtons}>
          <button
            className={styles.drawBtn}
            onClick={handleDraw}
            disabled={drawing || chanceCount === 0}
          >
            {drawing && drawMode === 'single' ? (
              <>
                <LoadingSpinner size="sm" />
                <span>抽取中...</span>
              </>
            ) : (
              '抽卡'
            )}
          </button>
          <button
            className={styles.drawBtnOutline}
            onClick={handleDrawX10}
            disabled={drawing || chanceCount === 0}
          >
            {drawing && drawMode === 'x10' ? (
              <>
                <LoadingSpinner size="sm" />
                <span>{drawProgress || '抽取中...'}</span>
              </>
            ) : (
              '抽卡 x 10'
            )}
          </button>
        </div>
      </div>

      {/* Progress message (retry status) */}
      {drawProgress && drawMode === 'single' && !drawing && (
        <p className={styles.progressHint}>{drawProgress}</p>
      )}

      {/* Error */}
      {error && <ErrorMessage message={error} />}

      {/* Single Result — clickable card preview */}
      {results.length === 1 && drawMode === 'single' && (
        <div className={styles.resultSingle}>
          <div
            className={styles.cardPreview}
            onClick={() => handleViewFull(results[0].publicKey)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter') handleViewFull(results[0].publicKey); }}
          >
            <div className={styles.previewHeader}>
              {results[0].title || '抽取的卡片'}
            </div>
            <div className={styles.previewContent}>
              {results[0].content ? (
                <p>{results[0].content.length > 100
                  ? results[0].content.slice(0, 100) + '...'
                  : results[0].content}</p>
              ) : (
                <p className={styles.previewPlaceholder}>卡片内容</p>
              )}
            </div>
            {results[0].byline && (
              <div className={styles.previewByline}>—— {results[0].byline}</div>
            )}
          </div>
        </div>
      )}

      {/* x10 Results — 5×2 card grid */}
      {results.length > 1 && (
        <div className={styles.resultGrid}>
          {results.map((card, i) => (
            <div
              key={card.publicKey}
              className={styles.resultGridCard}
              style={{ animationDelay: `${i * 0.08}s` }}
            >
              <div
                className={styles.gridCard}
                onClick={() => handleViewFull(card.publicKey)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter') handleViewFull(card.publicKey); }}
              >
                <div className={styles.gridCardTitle}>{card.title || '卡片'}</div>
                <div className={styles.gridCardContent}>
                  {card.content
                    ? (card.content.length > 60 ? card.content.slice(0, 60) + '...' : card.content)
                    : <span className={styles.gridCardPlaceholder}>-</span>
                  }
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
