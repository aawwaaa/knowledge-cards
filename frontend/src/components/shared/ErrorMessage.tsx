import styles from './ErrorMessage.module.css';

interface ErrorMessageProps {
  message: string;
  code?: string;
  onRetry?: () => void;
}

export function ErrorMessage({ message, code, onRetry }: ErrorMessageProps) {
  return (
    <div className={styles.container}>
      <div className={styles.icon}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="8" x2="12" y2="12" />
          <line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
      </div>
      <div className={styles.content}>
        <p className={styles.message}>{message}</p>
        {code && <span className={styles.code}>错误码: {code}</span>}
      </div>
      {onRetry && (
        <button className={styles.retryBtn} onClick={onRetry}>
          重试
        </button>
      )}
    </div>
  );
}
