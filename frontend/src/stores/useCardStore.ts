import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Card, DrawChance, DrawResult } from '../types';
import { STORAGE_KEY, SCHEMA_VERSION } from '../utils/constants';

interface CardStore {
  // ─── 版本号 ───
  version: number;

  // ─── 卡片集合 ───
  /** 我上传的卡片 (上传成功后追加) */
  cardsUploaded: Card[];
  /** 我抽取的卡片 (抽卡成功后追加) */
  cardsDrawn: Card[];

  // ─── 抽取机会 ───
  /** 当前的抽取机会列表 */
  drawChances: DrawChance[];

  // ─── 抽卡结果 (跨路由持久化) ───
  drawResults: DrawResult[];
  drawMode: 'single' | 'x10' | null;

  setDrawResults: (results: DrawResult[], mode: 'single' | 'x10' | null) => void;
  clearDrawResults: () => void;

  // ─── 访问者身份 (用于查看私有卡) ───
  /** 访问者 identity (44 字符) */
  visitorIdentity: string | null;
  /** 访问者签名 */
  visitorSignature: string | null;

  // ─── Actions ───
  /** 添加一张上传的卡片 */
  addCardUploaded: (card: Card) => void;

  /** 添加一张抽取的卡片 */
  addCardDrawn: (card: Card) => void;

  /** 批量设置抽取机会 */
  setDrawChances: (chances: DrawChance[]) => void;

  /** 追加新的抽取机会 */
  addDrawChances: (chances: DrawChance[]) => void;

  /** 移除一个抽取机会 (使用后) */
  removeDrawChance: (identity: string) => void;

  /** 设置访问者身份与签名 */
  setVisitorAuth: (identity: string, signature: string) => void;

  /** 清除所有数据 (用户手动触发) */
  clearStore: () => void;

  /** 收集所有已拥有的公钥 */
  getAllOwnedKeys: () => string[];
}

export const useCardStore = create<CardStore>()(
  persist(
    (set, get) => ({
      // ─── 初始状态 ───
      version: SCHEMA_VERSION,
      cardsUploaded: [],
      cardsDrawn: [],
      drawChances: [],
      visitorIdentity: null,
      visitorSignature: null,

      // ─── 抽卡结果 ───
      drawResults: [],
      drawMode: null,

      setDrawResults: (results, mode) =>
        set({ drawResults: results, drawMode: mode }),

      clearDrawResults: () =>
        set({ drawResults: [], drawMode: null }),

      // ─── Actions ───
      addCardUploaded: (card) =>
        set((state) => ({
          cardsUploaded: [...state.cardsUploaded, card],
        })),

      addCardDrawn: (card) =>
        set((state) => ({
          cardsDrawn: [...state.cardsDrawn, card],
        })),

      setDrawChances: (chances) =>
        set({ drawChances: chances }),

        addDrawChances: (chances) =>
        set((state) => ({
          drawChances: [...state.drawChances, ...chances],
        })),

      removeDrawChance: (identity) =>
        set((state) => ({
          drawChances: state.drawChances.filter(
            (c) => c.identity !== identity
          ),
        })),

      setVisitorAuth: (identity, signature) =>
        set({
          visitorIdentity: identity,
          visitorSignature: signature,
        }),

      clearStore: () =>
        set({
          cardsUploaded: [],
          cardsDrawn: [],
          drawChances: [],
          visitorIdentity: null,
          visitorSignature: null,
          version: SCHEMA_VERSION,
        }),

      getAllOwnedKeys: () => {
        const state = get();
        const uploadedKeys = state.cardsUploaded.map((c) => c.publicKey);
        const drawnKeys = state.cardsDrawn.map((c) => c.publicKey);
        return [...uploadedKeys, ...drawnKeys];
      },
    }),
    {
      name: STORAGE_KEY,
      version: SCHEMA_VERSION,
      partialize: (state) => {
        const { drawResults, drawMode, ...rest } = state;
        return rest;
      },
    }
  )
);
