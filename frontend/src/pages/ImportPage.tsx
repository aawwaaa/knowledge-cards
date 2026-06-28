import { useState, useEffect, useCallback, useRef } from 'react';
import { useCardStore } from '../stores/useCardStore';
import { ImportPreview } from '../components/ImportPreview';
import { LoadingSpinner } from '../components/shared/LoadingSpinner';
import { ErrorMessage } from '../components/shared/ErrorMessage';
import { parseImportContent } from '../utils/parser';
import { LIMITS, APP_NAME } from '../utils/constants';
import { formatFileSize } from '../utils/format';
import type { ParsedEntry } from '../types';
import styles from './ImportPage.module.css';

interface ImportSummary {
  cardsImported: number;
  chancesImported: number;
}

export function ImportPage() {
  const [entries, setEntries] = useState<ParsedEntry[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const addCardUploaded = useCardStore((s) => s.addCardUploaded);
  const addCardDrawn = useCardStore((s) => s.addCardDrawn);
  const addDrawChances = useCardStore((s) => s.addDrawChances);
  const getAllOwnedKeys = useCardStore((s) => s.getAllOwnedKeys);

  useEffect(() => {
    document.title = `${APP_NAME} - 导入`;
  }, []);

  const existingKeys = getAllOwnedKeys();

  const handleFileSelect = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reset state
    setError(null);
    setSummary(null);
    setSelected(new Set());

    // Check file size
    if (file.size > LIMITS.FILE_SIZE_MAX) {
      setError(`文件过大 (${formatFileSize(file.size)})，最大支持 ${formatFileSize(LIMITS.FILE_SIZE_MAX)}`);
      return;
    }

    // Check encoding / read
    setFileName(file.name);

    try {
      const text = await file.text();
      if (!text.trim()) {
        setError('文件内容为空');
        return;
      }

      const parsed = parseImportContent(text);
      if (parsed.length === 0) {
        setError('未解析到有效条目，请确认文件格式正确');
        return;
      }

      setEntries(parsed);
      // Pre-select all non-duplicate entries
      const initialSelected = new Set<number>();
      parsed.forEach((entry, index) => {
        const key = entry.type === 'CARD'
          ? String(entry.data.publicKey || '')
          : String(entry.data.identity || '');
        if (!key || !existingKeys.includes(key)) {
          initialSelected.add(index);
        }
      });
      setSelected(initialSelected);
    } catch (err) {
      setError('文件读取失败，请确认文件编码为 UTF-8');
    }
  }, [existingKeys]);

  const handleToggle = useCallback((index: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  }, []);

  const handleImport = useCallback(async () => {
    if (selected.size === 0) return;

    setImporting(true);
    setError(null);

    let cardsImported = 0;
    let chancesImported = 0;

    try {
      for (const index of selected) {
        const entry = entries[index];

        if (entry.type === 'CARD') {
          const card = {
            publicKey: String(entry.data.publicKey || ''),
            privateKey: String(entry.data.privateKey || ''),
            title: String(entry.data.title || ''),
            content: String(entry.data.content || ''),
            author: String(entry.data.author || ''),
            isPublic: Boolean(entry.data.isPublic),
            uploaderIdentity: String(entry.data.uploaderIdentity || ''),
            uploaderSignature: entry.data.uploaderSignature as { role: 'uploader'; signature: string } | undefined,
            visitorIdentity: String(entry.data.visitorIdentity || ''),
            visitorSignature: entry.data.visitorSignature as { role: 'visitor'; signature: string } | undefined,
          };
          addCardUploaded(card);
          cardsImported++;
        } else {
          const chance = {
            identity: String(entry.data.identity || ''),
            signature: String(entry.data.signature || ''),
            used: Boolean(entry.data.used),
          };
          addDrawChances([chance]);
          chancesImported++;
        }
      }

      setSummary({ cardsImported, chancesImported });
      setEntries([]);
      setSelected(new Set());
      setFileName(null);

      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (err) {
      setError('导入过程中发生错误');
    } finally {
      setImporting(false);
    }
  }, [selected, entries, addCardUploaded, addCardDrawn, addDrawChances]);

  const handleReset = () => {
    setEntries([]);
    setSelected(new Set());
    setError(null);
    setSummary(null);
    setFileName(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className={styles.page}>
      <h1 className={styles.pageTitle}>导入数据</h1>
      <p className={styles.pageDesc}>
        导入之前导出的备份文件 (.txt)，恢复卡片和抽取机会数据
      </p>

      {/* Summary after import */}
      {summary && (
        <div className={styles.summaryPanel}>
          <div className={styles.summaryIcon}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
          </div>
          <div className={styles.summaryBody}>
            <h3 className={styles.summaryTitle}>导入完成</h3>
            <p className={styles.summaryDesc}>
              成功导入 {summary.cardsImported} 张卡片，{summary.chancesImported} 个机会
            </p>
          </div>
        </div>
      )}

      {/* Error */}
      {error && <ErrorMessage message={error} />}

      {/* File Input */}
      {entries.length === 0 && !summary && (
        <div className={styles.dropZone}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt"
            onChange={handleFileSelect}
            className={styles.fileInput}
            id="import-file"
          />
          <label htmlFor="import-file" className={styles.dropLabel}>
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            <span className={styles.dropText}>
              点击选择备份文件 (.txt)
            </span>
            <span className={styles.dropHint}>
              最大支持 {formatFileSize(LIMITS.FILE_SIZE_MAX)}
            </span>
          </label>
        </div>
      )}

      {/* Preview */}
      {entries.length > 0 && (
        <>
          <div className={styles.fileInfo}>
            <span className={styles.fileName}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
              </svg>
              {fileName}
            </span>
            <button className={styles.resetBtn} onClick={handleReset}>
              重新选择
            </button>
          </div>

          <ImportPreview
            entries={entries}
            selected={selected}
            onToggle={handleToggle}
            existingKeys={existingKeys}
          />

          <button
            className={styles.importBtn}
            onClick={handleImport}
            disabled={importing || selected.size === 0}
          >
            {importing ? (
              <>
                <LoadingSpinner size="sm" />
                <span>导入中...</span>
              </>
            ) : (
              <>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>确认导入 ({selected.size} 项)</span>
              </>
            )}
          </button>
        </>
      )}
    </div>
  );
}
