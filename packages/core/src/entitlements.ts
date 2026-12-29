import type { FeatureCatalogItem, FeatureKey } from './types.js';

/**
 * PeriodPal is a 100% free product with zero paywalls, zero subscriptions, and zero ads.
 * All implemented capabilities are unlocked for every registered user.
 */
export const IS_FREE_PRODUCT = true as const;

export const FEATURE_CATALOG: FeatureCatalogItem[] = [
  {
    key: 'core_tracking',
    label: '经期与症状完整记录',
    description: '经血量、痛经、腰酸/疲劳/头痛、情绪、睡眠及自定义症状',
    phase: 1,
    availableNow: true,
  },
  {
    key: 'smart_prediction',
    label: '个性化智能周期预测',
    description: '基于个人历史加权与中位数算法，支持不规律周期波动区间',
    phase: 1,
    availableNow: true,
  },
  {
    key: 'basic_analytics',
    label: '周期趋势与症状统计',
    description: '最近 12 个月周期趋势、均值、持续时间、症状频率与不规律评估',
    phase: 1,
    availableNow: true,
  },
  {
    key: 'data_export',
    label: '隐私控制与数据导出/删除',
    description: '默认本地加密存储，支持一键导出 JSON/CSV 与彻底删除账户',
    phase: 1,
    availableNow: true,
  },
  {
    key: 'cloud_sync_multi_device',
    label: '可选端到端加密云同步',
    description: '经明确同意后在设备间同步密文快照（阶段一已提供基础接口，阶段二完善自动增量合并）',
    phase: 2,
    availableNow: true,
  },
  {
    key: 'symptom_correlation_insights',
    label: '周期×睡眠×情绪交叉分析',
    description: '发现经期前后状态变化的长期相关性（规划于阶段三，继续免费开放）',
    phase: 3,
    availableNow: false,
  },
  {
    key: 'ai_deep_report',
    label: '周期健康总结解读报告',
    description: '经本人单独授权后生成科学温和的周期变化总结（规划于阶段三，继续免费开放）',
    phase: 3,
    availableNow: false,
  },
  {
    key: 'clinician_pdf_export',
    label: '妇科就诊摘要 PDF 导出',
    description: '一键整理近 6～12 个月周期与症状记录，方便线下沟通（规划于阶段三，继续免费开放）',
    phase: 3,
    availableNow: false,
  },
];

const AVAILABLE_FEATURES = new Set<FeatureKey>(
  FEATURE_CATALOG.filter((f) => f.availableNow).map((f) => f.key),
);

export function hasFeatureAccess(feature: FeatureKey): boolean {
  return AVAILABLE_FEATURES.has(feature);
}

export function listAvailableFeatures(): FeatureKey[] {
  return Array.from(AVAILABLE_FEATURES);
}
