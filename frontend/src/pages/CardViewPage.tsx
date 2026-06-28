import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { fetchCard, ApiError } from '../services/api';
import { useCardStore } from '../stores/useCardStore';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { CommentSection } from '../components/CommentSection';
import { LoadingSpinner } from '../components/shared/LoadingSpinner';
import { ErrorMessage } from '../components/shared/ErrorMessage';
import { EmptyState } from '../components/shared/EmptyState';
import { ROUTES, ERROR_MESSAGES, APP_NAME } from '../utils/constants';
import type { AuthHeaders, CardResponse } from '../types';
import styles from './CardViewPage.module.css';

export function CardViewPage() {
  const { publicKey } = useParams<{ publicKey: string }>();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [noAccess, setNoAccess] = useState(false);
  const [card, setCard] = useState<CardResponse | null>(null);

  const visitorIdentity = useCardStore((s) => s.visitorIdentity);
  const visitorSignature = useCardStore((s) => s.visitorSignature);
  const cardsUploaded = useCardStore((s) => s.cardsUploaded);
  const cardsDrawn = useCardStore((s) => s.cardsDrawn);

  useEffect(() => {
    document.title = publicKey
      ? `${APP_NAME} - 查看卡片`
      : APP_NAME;
  }, [publicKey]);

  const loadCard = useCallback(async () => {
    if (!publicKey) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setNotFound(false);
    setNoAccess(false);
    setCard(null);

    const uploaded = cardsUploaded.find((c) => c.publicKey === publicKey);
    const drawn = cardsDrawn.find((c) => c.publicKey === publicKey);

    let auth: AuthHeaders | undefined;
    if (uploaded?.uploaderSignature && uploaded.uploaderIdentity) {
      auth = {
        identity: uploaded.uploaderIdentity,
        role: 'uploader',
        signature: uploaded.uploaderSignature.signature,
      };
    } else if (drawn?.visitorSignature && drawn.visitorIdentity) {
      auth = {
        identity: drawn.visitorIdentity,
        role: 'visitor',
        signature: drawn.visitorSignature.signature,
      };
    }

    try {
      const cardData = await fetchCard(publicKey, auth);
      setCard(cardData);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'CARD_NOT_FOUND') {
          setNotFound(true);
        } else if (err.code === 'MISSING_AUTH') {
          setNoAccess(true);
        } else {
          setError(ERROR_MESSAGES[err.code] || err.message);
        }
      } else {
        setError(ERROR_MESSAGES.NETWORK_ERROR);
      }
    } finally {
      setLoading(false);
    }
  }, [publicKey, cardsUploaded, cardsDrawn]);

  useEffect(() => {
    loadCard();
  }, [loadCard]);

  const authHeadersForComments = useMemo((): AuthHeaders | undefined => {
    const uploaded = cardsUploaded.find((c) => c.publicKey === publicKey);
    if (uploaded?.uploaderSignature && uploaded.uploaderIdentity) {
      return {
        identity: uploaded.uploaderIdentity,
        role: 'uploader',
        signature: uploaded.uploaderSignature.signature,
      };
    }

    const drawn = cardsDrawn.find((c) => c.publicKey === publicKey);
    if (drawn?.visitorSignature && drawn.visitorIdentity) {
      return {
        identity: drawn.visitorIdentity,
        role: 'visitor',
        signature: drawn.visitorSignature.signature,
      };
    }

    // Fall back to global visitor credentials
    if (visitorIdentity && visitorSignature) {
      return {
        identity: visitorIdentity,
        role: 'visitor',
        signature: visitorSignature,
      };
    }

    return undefined;
  }, [publicKey, cardsUploaded, cardsDrawn, visitorIdentity, visitorSignature]);

  const identityForComments = card?.uploaderIdentity || visitorIdentity || '';
  const hasAuth = !!authHeadersForComments;

  const handleBackdropClick = useCallback((e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      navigate(-1);
    }
  }, [navigate]);

  // ─── Loading ───
  if (loading) {
    return (
      <div className={styles.loadingState}>
        <div className={styles.loadingInner}>
          <LoadingSpinner text="加载卡片中..." />
        </div>
      </div>
    );
  }

  // ─── Not Found ───
  if (notFound) {
    return (
      <div className={styles.notFoundState}>
        <div className={styles.notFoundInner}>
          <div className={styles.errorIcon}>
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M16 16s-1.5-2-4-2-4 2-4 2" />
              <line x1="9" y1="9" x2="9.01" y2="9" />
              <line x1="15" y1="9" x2="15.01" y2="9" />
            </svg>
          </div>
          <h2 className={styles.errorTitle}>卡片不存在</h2>
          <p className={styles.errorDesc}>
            该卡片可能已被删除，或者链接有误
          </p>
          <button
            className={styles.backBtn}
            onClick={() => navigate(ROUTES.HOME)}
          >
            返回首页
          </button>
        </div>
      </div>
    );
  }

  // ─── No Access ───
  if (noAccess && !card) {
    return (
      <div className={styles.notFoundState}>
        <div className={styles.notFoundInner}>
          <EmptyState
            icon="🔒"
            title="无法访问此卡片"
            description="此卡片为非公开卡片，且你没有有效的访问凭证"
          />
        </div>
      </div>
    );
  }

  // ─── Error ───
  if (error) {
    return (
      <div className={styles.errorState}>
        <div className={styles.errorInner}>
          <ErrorMessage message={error} onRetry={loadCard} />
        </div>
      </div>
    );
  }

  // ─── Card Content ───
  if (!card) return null;

  return (
    <div className={styles.overlay} onClick={handleBackdropClick}>
      {/* Backdrop hint */}
      <span className={styles.backdropHint}>点击两侧空白处退出</span>

      {/* Centered modal container */}
      <div className={styles.modalContainer} onClick={(e) => e.stopPropagation()}>
        <h1 className={styles.modalTitle}>{card.title}</h1>

        {card.byline && (
          <p className={styles.modalByline}>—— {card.byline}</p>
        )}

        <div className={styles.modalContent}>
          {card.content ? (
            <MarkdownRenderer content={card.content} />
          ) : (
            <p className={styles.noContent}>此卡片没有内容</p>
          )}
        </div>
      </div>

      {/* Scroll prompt */}
      <p className={styles.scrollPrompt}>向下滚动为讨论区</p>

      {/* Discussion area below modal in document flow */}
      <div className={styles.discussionArea}>
        <CommentSection
          cardPublicKey={publicKey!}
          isAuthenticated={hasAuth}
          identity={identityForComments}
          authHeaders={authHeadersForComments}
        />
      </div>
    </div>
  );
}
