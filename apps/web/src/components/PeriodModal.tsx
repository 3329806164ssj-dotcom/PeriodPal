import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { getLocalToday, type PeriodRecord } from '@periodpal/core';
import { Button, ModalSheet } from './ui';

export function PeriodModal({
  open,
  onClose,
  initialDate,
  editingPeriod,
  onSave,
  onDelete,
}: {
  open: boolean;
  onClose: () => void;
  initialDate?: string;
  editingPeriod?: PeriodRecord | null;
  onSave: (input: {
    id?: string;
    startDate: string;
    endDate: string | null;
    note?: string;
  }) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}) {
  const [startDate, setStartDate] = useState(initialDate ?? getLocalToday());
  const [endDate, setEndDate] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingPeriod) {
      setStartDate(editingPeriod.startDate);
      setEndDate(editingPeriod.endDate ?? '');
      setNote(editingPeriod.note ?? '');
    } else {
      setStartDate(initialDate ?? getLocalToday());
      setEndDate('');
      setNote('');
    }
    setError(null);
  }, [open, editingPeriod, initialDate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onSave({
        id: editingPeriod?.id,
        startDate,
        endDate: endDate.trim() === '' ? null : endDate.trim(),
        note,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败，请检查输入');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingPeriod || !onDelete) return;
    if (!window.confirm('确定删除这条经期记录吗？预测区间将立即重新计算。')) return;
    setSaving(true);
    try {
      await onDelete(editingPeriod.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={editingPeriod ? '编辑经期记录' : '记录实际经期'}
      subtitle="保存后预测引擎会立即依据您的真实历史重新计算"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-[13px] font-medium text-[#2F2A2C] mb-1.5">
            月经开始日期 <span className="text-[#D9788D]">*</span>
          </label>
          <input
            type="date"
            required
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full rounded-2xl border border-[#DFD4CE] bg-white px-4 py-3 text-[14.5px] text-[#2F2A2C] tabular-nums focus:border-[#D9788D] focus:outline-none focus:ring-2 focus:ring-[#FBECEF]"
          />
        </div>

        <div>
          <label className="block text-[13px] font-medium text-[#2F2A2C] mb-1.5">
            月经结束日期（可选，尚未结束可先留空）
          </label>
          <input
            type="date"
            value={endDate}
            min={startDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full rounded-2xl border border-[#DFD4CE] bg-white px-4 py-3 text-[14.5px] text-[#2F2A2C] tabular-nums focus:border-[#D9788D] focus:outline-none focus:ring-2 focus:ring-[#FBECEF]"
          />
          {endDate ? (
            <button
              type="button"
              onClick={() => setEndDate('')}
              className="mt-1.5 text-[12px] text-[#988E92] hover:text-[#685F63] cursor-pointer"
            >
              清空结束日期
            </button>
          ) : null}
        </div>

        <div>
          <label className="block text-[13px] font-medium text-[#2F2A2C] mb-1.5">
            备注（仅加密保存在本地）
          </label>
          <textarea
            rows={2}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="例如：本月熬夜赶论文、提前两天、状态平稳..."
            className="w-full rounded-2xl border border-[#DFD4CE] bg-white px-4 py-2.5 text-[14px] text-[#2F2A2C] placeholder:text-[#B4A9AD] focus:border-[#D9788D] focus:outline-none focus:ring-2 focus:ring-[#FBECEF]"
          />
        </div>

        {error ? (
          <div className="rounded-xl bg-[#FDF0F2] border border-[#F2D0D6] px-3.5 py-2.5 text-[13px] text-[#B24F68]">
            {error}
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-3 pt-2">
          {editingPeriod && onDelete ? (
            <Button type="button" variant="ghost" onClick={handleDelete} disabled={saving}>
              <Trash2 className="h-4 w-4 text-[#C44D5A]" />
              <span className="text-[#C44D5A]">删除</span>
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2.5">
            <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
              取消
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? '保存中…' : '保存记录'}
            </Button>
          </div>
        </div>
      </form>
    </ModalSheet>
  );
}
