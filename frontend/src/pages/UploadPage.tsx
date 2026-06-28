import { useState, useEffect, useCallback } from 'react';
import { NavLink } from 'react-router-dom';
import { uploadCard, claimChances, ApiError } from '../services/api';
import { useCardStore } from '../stores/useCardStore';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { LoadingSpinner } from '../components/shared/LoadingSpinner';
import { ErrorMessage } from '../components/shared/ErrorMessage';
import { LIMITS, ERROR_MESSAGES, APP_NAME, ROUTES } from '../utils/constants';
import { copyToClipboard } from '../utils/format';
import { generateExportContent } from '../utils/parser';
import { createUploaderSignature } from '../services/crypto';
import type { Card } from '../types';
import styles from './UploadPage.module.css';

export function UploadPage() {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [byline, setByline] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ title?: string; content?: string; byline?: string }>({});
  const [successCard, setSuccessCard] = useState<{
    card: Card;
    identity: string;
    backupContent: string;
  } | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimLoading, setClaimLoading] = useState(false);
  const [previewMode, setPreviewMode] = useState<'preview' | 'code'>('code');

  const addCardUploaded = useCardStore((s) => s.addCardUploaded);
  const addDrawChances = useCardStore((s) => s.addDrawChances);

  useEffect(() => {
    document.title = `${APP_NAME} - 上传卡片`;
  }, []);

  const validate = useCallback((): boolean => {
    const errors: { title?: string; content?: string; byline?: string } = {};
    const titleTrimmed = title.trim();
    const contentTrimmed = content.trim();
    const bylineTrimmed = byline.trim();

    if (!titleTrimmed) {
      errors.title = '标题不能为空';
    } else if (titleTrimmed.length > LIMITS.TITLE_MAX_LENGTH) {
      errors.title = `标题不能超过 ${LIMITS.TITLE_MAX_LENGTH} 个字符`;
    }

    if (!contentTrimmed) {
      errors.content = '内容不能为空';
    } else if (contentTrimmed.length > LIMITS.CONTENT_MAX_LENGTH) {
      errors.content = `内容不能超过 ${LIMITS.CONTENT_MAX_LENGTH} 个字符`;
    }

    if (bylineTrimmed.length > LIMITS.AUTHOR_MAX_LENGTH) {
      errors.byline = `署名不能超过 ${LIMITS.AUTHOR_MAX_LENGTH} 个字符`;
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }, [title, content, byline]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    setError(null);
    setSuccessCard(null);
    setClaimError(null);

    try {
      const res = await uploadCard({
        title: title.trim(),
        content: content.trim(),
        byline: byline.trim() || undefined,
      });

      const { card: cardData, privateKey } = res;

      const identity = cardData.uploaderIdentity;

      // Build card object
      const newCard: Card = {
        publicKey: cardData.publicKey,
        privateKey: privateKey,
        title: cardData.title,
        content: cardData.content,
        byline: cardData.byline || undefined,
        isPublic: cardData.isPublic,
        uploaderIdentity: identity,
        uploaderSignature: createUploaderSignature(identity, privateKey),
      };

      addCardUploaded(newCard);

      // Claim chances
      setClaimLoading(true);
      try {
        const claimRes = await claimChances({ identity });
        const mappedChances = claimRes.chances.map((c) => ({
          identity: c.identity,
          signature: c.serverSignature,
          used: false,
        }));
        addDrawChances(mappedChances);
      } catch (claimErr) {
        if (claimErr instanceof ApiError) {
          setClaimError(ERROR_MESSAGES[claimErr.code] || claimErr.message);
        } else {
          setClaimError(ERROR_MESSAGES.NETWORK_ERROR);
        }
      } finally {
        setClaimLoading(false);
      }

      const currentChances = useCardStore.getState().drawChances;
      const recentChances = currentChances.filter((c) => !c.used).slice(-3);
      const exportText = generateExportContent([newCard], recentChances);
      const blob = new Blob([exportText], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `knowledge-card-${newCard.publicKey.slice(0, 8)}.txt`;
      a.click();
      URL.revokeObjectURL(url);

      setSuccessCard({
        card: newCard,
        identity,
        backupContent: exportText,
      });

      // Reset form
      setTitle('');
      setContent('');
      setByline('');
      setFieldErrors({});
    } catch (err) {
      if (err instanceof ApiError) {
        setError(ERROR_MESSAGES[err.code] || err.message);
      } else {
        setError(ERROR_MESSAGES.NETWORK_ERROR);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyIdentity = async () => {
    if (successCard) {
      const ok = await copyToClipboard(successCard.identity);
      if (ok) {
        // Brief visual feedback
        const btn = document.activeElement as HTMLButtonElement;
        if (btn) {
          const orig = btn.textContent;
          btn.textContent = '已复制!';
          setTimeout(() => {
            btn.textContent = orig;
          }, 2000);
        }
      }
    }
  };

  const titleCharsLeft = LIMITS.TITLE_MAX_LENGTH - title.length;
  const contentCharsLeft = LIMITS.CONTENT_MAX_LENGTH - content.length;

  return (
    <div className={styles.page}>
      {/* ─── Heading ─── */}
      <div className={styles.headingGroup}>
        <h1 className={styles.mainTitle}>欢迎来到 Knowledge Cards!</h1>
        <p className={styles.subtitle}>分享你的知识，来获得抽卡机会</p>
      </div>

      {/* ─── Error Banner ─── */}
      {error && <ErrorMessage message={error} />}

      {/* ─── Success Panel ─── */}
      {successCard && (
        <div className={styles.successPanel}>
          <p className={styles.successText}>提交成功，抽卡次数 +3</p>
          <NavLink to={ROUTES.DRAW} className={styles.drawLink}>前往抽卡</NavLink>
          <button className={styles.copyIdentityBtn} onClick={handleCopyIdentity}>
            复制身份标识
          </button>
          {claimError && (
            <p className={styles.claimErrorText}>领取机会失败: {claimError}</p>
          )}
        </div>
      )}

      {/* ─── Upload Form ─── */}
      <form className={styles.form} onSubmit={handleSubmit}>
        {/* ─── Title ─── */}
        <div className={styles.field}>
          <label className={styles.label} htmlFor="title">
            标题 <span className={styles.required}>*</span>
          </label>
          <input
            id="title"
            className={`${styles.input} ${fieldErrors.title ? styles.inputError : ''}`}
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="输入卡片标题"
            maxLength={LIMITS.TITLE_MAX_LENGTH}
            disabled={submitting}
          />
          <div className={styles.fieldFooter}>
            {fieldErrors.title && (
              <span className={styles.fieldError}>{fieldErrors.title}</span>
            )}
            <span className={`${styles.charCount} ${titleCharsLeft < 10 ? styles.charCountWarn : ''}`}>
              剩余 {titleCharsLeft}
            </span>
          </div>
        </div>

        {/* ─── Byline ─── */}
        <div className={styles.field}>
          <label className={styles.label} htmlFor="byline">
            署名
          </label>
          <input
            id="byline"
            className={`${styles.input} ${fieldErrors.byline ? styles.inputError : ''}`}
            type="text"
            value={byline}
            onChange={(e) => setByline(e.target.value)}
            placeholder="你的名字或昵称 (可选)"
            maxLength={LIMITS.AUTHOR_MAX_LENGTH}
            disabled={submitting}
          />
          {fieldErrors.byline && (
            <span className={styles.fieldError}>{fieldErrors.byline}</span>
          )}
        </div>

        {/* ─── Content / Editor ─── */}
        <div className={styles.editorSection}>
          <div className={styles.editorHeader}>
            <label className={styles.label}>
              内容 (Markdown) <span className={styles.required}>*</span>
            </label>
            <div className={styles.toggleTabs}>
              <button
                type="button"
                className={`${styles.toggleTab} ${previewMode === 'preview' ? styles.toggleTabActive : ''}`}
                onClick={() => setPreviewMode('preview')}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                预览
              </button>
              <button
                type="button"
                className={`${styles.toggleTab} ${previewMode === 'code' ? styles.toggleTabActive : ''}`}
                onClick={() => setPreviewMode('code')}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="16 18 22 12 16 6" />
                  <polyline points="8 6 2 12 8 18" />
                </svg>
                代码
              </button>
            </div>
          </div>

          <div className={styles.editorBody}>
            {previewMode === 'preview' ? (
              <div className={styles.previewContent}>
                {content.trim() ? (
                  <MarkdownRenderer content={content} />
                ) : (
                  <p className={styles.previewPlaceholder}>在此预览 Markdown 渲染效果</p>
                )}
              </div>
            ) : (
              <textarea
                id="content"
                className={`${styles.textarea} ${fieldErrors.content ? styles.inputError : ''}`}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="使用 Markdown 格式编写卡片内容..."
                maxLength={LIMITS.CONTENT_MAX_LENGTH}
                disabled={submitting}
              />
            )}
          </div>

          <div className={styles.editorFooter}>
            {fieldErrors.content && (
              <span className={styles.fieldError}>{fieldErrors.content}</span>
            )}
            <span className={`${styles.charCount} ${contentCharsLeft < 100 ? styles.charCountWarn : ''}`}>
              剩余 {contentCharsLeft}
            </span>
          </div>
        </div>

        {/* ─── Submit ─── */}
        <button
          className={styles.submitBtn}
          type="submit"
          disabled={submitting || !title.trim() || !content.trim()}
        >
          {submitting ? (
            <>
              <LoadingSpinner size="sm" />
              <span>上传中...</span>
            </>
          ) : (
            <>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              <span>上传卡片</span>
            </>
          )}
        </button>
      </form>
    </div>
  );
}
