import { shortIdentity } from '../utils/format';
import styles from './ChanceItem.module.css';

interface ChanceItemProps {
  chance: {
    identity: string;
    signature: string;
    used: boolean;
  };
}

export function ChanceItem({ chance }: ChanceItemProps) {
  return (
    <div className={`${styles.item} ${chance.used ? styles.used : styles.unused}`}>
      <div className={styles.icon}>
        {chance.used ? '✅' : '🎴'}
      </div>
      <div className={styles.body}>
        <span className={styles.identity}>
          {shortIdentity(chance.identity, 16)}
        </span>
        {chance.used && (
          <span className={styles.signatureLabel}>已使用</span>
        )}
      </div>
      <span
        className={`${styles.badge} ${chance.used ? styles.badgeUsed : styles.badgeUnused}`}
      >
        {chance.used ? '已使用' : '未使用'}
      </span>
    </div>
  );
}
