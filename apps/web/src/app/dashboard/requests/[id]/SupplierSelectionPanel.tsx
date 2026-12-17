'use client';

import { useMemo, useState } from 'react';
import { apiAuthPost } from '@/lib/api';

interface Offer {
  supplierName: string;
  region?: string;
  price?: number;
  currency?: string;
  leadTimeDays?: number;
  inStock?: boolean;
  isAnalogue?: boolean;
  matchedLineIndex?: number;
  warehouseName?: string;
  stockKg?: number;
  stockConfidence?: 'CONFIRMED' | 'ESTIMATED' | 'PARTIAL' | 'UNKNOWN';
  unitPricePerKg?: number;
  technicalMatch?: 'EXACT' | 'ANALOGUE' | 'INCOMPATIBLE';
}

interface RequestLine {
  id: string;
  sortOrder: number;
  rawLine?: string | null;
}

interface SavedSelection {
  lineId: string;
  offerIndex: number;
  reason: string;
  offerSnapshot?: Offer;
  analogueApproved?: boolean;
  allocations?: Array<{ offerIndex: number; quantityKg: number; offerSnapshot?: Offer; analogueApproved?: boolean }>;
}

interface Props {
  requestId: string;
  lines: RequestLine[];
  offers: Offer[];
  selections: SavedSelection[];
  onSaved: () => void;
}

const reasons = [
  { value: 'price', label: 'Лучшая цена' },
  { value: 'availability', label: 'Наличие и объём' },
  { value: 'delivery', label: 'Доставка / география' },
  { value: 'lead_time', label: 'Срок поставки' },
  { value: 'payment_terms', label: 'Условия оплаты' },
  { value: 'supplier_reliability', label: 'Надёжность поставщика' },
  { value: 'technical_fit', label: 'Техническое соответствие' },
  { value: 'other', label: 'Другая причина' },
];

export function SupplierSelectionPanel({ requestId, lines, offers, selections, onSaved }: Props) {
  const [choices, setChoices] = useState<Record<string, { offerIndex: string; reason: string; comment: string; approveAnalogue: boolean; splitQuantities: Record<string, string> }>>({});
  const [savingLine, setSavingLine] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const selectedByLine = useMemo(
    () => new Map(selections.map((selection) => [selection.lineId, selection])),
    [selections],
  );

  async function save(line: RequestLine) {
    const saved = selectedByLine.get(line.id);
    const choice = choices[line.id] ?? {
      offerIndex: saved ? String(saved.offerIndex) : '',
      reason: saved?.reason ?? 'price',
      comment: '',
      approveAnalogue: saved?.analogueApproved ?? false,
      splitQuantities: Object.fromEntries((saved?.allocations ?? []).map((item) => [String(item.offerIndex), String(item.quantityKg)])),
    };
    const allocations = Object.entries(choice.splitQuantities)
      .map(([offerIndex, quantity]) => ({ offerIndex: Number(offerIndex), quantityKg: Number(quantity) }))
      .filter((item) => Number.isInteger(item.offerIndex) && Number.isFinite(item.quantityKg) && item.quantityKg > 0);
    if (choice.offerIndex === '' && allocations.length === 0) return;
    setSavingLine(line.id);
    setError(null);
    try {
      await apiAuthPost<unknown>(`/requests/${requestId}/selection`, {
        lineId: line.id,
        offerIndex: allocations.length > 0 ? allocations[0].offerIndex : Number(choice.offerIndex),
        allocations: allocations.length > 0 ? allocations : undefined,
        reason: choice.reason,
        comment: choice.comment.trim() || undefined,
        approveAnalogue: choice.approveAnalogue,
      });
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Не удалось сохранить выбор поставщика');
    } finally {
      setSavingLine(null);
    }
  }

  return (
    <section className="mt-8 rounded-lg border border-slate-800 bg-slate-900 p-5">
      <h2 className="font-medium">Выбор поставщика менеджером</h2>
      <p className="mt-1 text-xs text-slate-500">
        Система предлагает варианты. Окончательный выбор и причина фиксируются менеджером.
      </p>
      <div className="mt-4 space-y-5">
        {lines.map((line) => {
          const candidates = offers
            .map((offer, offerIndex) => ({ offer, offerIndex }))
            .filter(({ offer }) =>
              typeof offer.matchedLineIndex === 'number'
                ? offer.matchedLineIndex === line.sortOrder
                : lines.length === 1,
            );
          const saved = selectedByLine.get(line.id);
          const choice = choices[line.id] ?? {
            offerIndex: saved ? String(saved.offerIndex) : '',
            reason: saved?.reason ?? 'price',
            comment: '',
            approveAnalogue: saved?.analogueApproved ?? false,
            splitQuantities: Object.fromEntries((saved?.allocations ?? []).map((item) => [String(item.offerIndex), String(item.quantityKg)])),
          };
          const selectedOffer = candidates.find(({ offerIndex }) => String(offerIndex) === choice.offerIndex)?.offer;
          const splitHasAnalogue = candidates.some(({ offer, offerIndex }) =>
            offer.isAnalogue === true && Number(choice.splitQuantities[String(offerIndex)] ?? 0) > 0,
          );
          const hasSplit = Object.values(choice.splitQuantities).some((value) => Number(value) > 0);

          return (
            <div key={line.id} className="rounded-md border border-slate-800 p-4">
              <div className="text-sm font-medium">{line.rawLine ?? 'Позиция заявки'}</div>
              {saved && (
                <div className="mt-2 text-xs text-emerald-300">
                  Выбран: {saved.offerSnapshot?.supplierName ?? offers[saved.offerIndex]?.supplierName ?? 'Поставщик'}
                  {' · '}
                  {reasons.find((item) => item.value === saved.reason)?.label ?? saved.reason}
                  {saved.allocations && saved.allocations.length > 1 && (
                    <div className="mt-1 text-slate-400">
                      Разбивка: {saved.allocations.map((item) =>
                        (item.offerSnapshot?.supplierName ?? offers[item.offerIndex]?.supplierName ?? 'Поставщик') +
                        ' — ' + item.quantityKg.toLocaleString('ru-RU') + ' кг',
                      ).join(' · ')}
                    </div>
                  )}
                </div>
              )}
              {candidates.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">
                  Для этой позиции пока нет однозначно привязанных предложений.
                </p>
              ) : (
                <div className="mt-3 grid gap-3 md:grid-cols-[1fr_220px]">
                  <label className="text-xs text-slate-400">
                    Предложение поставщика
                    <select
                      value={choice.offerIndex}
                      onChange={(event) => setChoices((current) => ({
                        ...current,
                        [line.id]: { ...choice, offerIndex: event.target.value, approveAnalogue: false, splitQuantities: {} },
                      }))}
                      className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    >
                      <option value="">Выберите предложение</option>
                      {candidates.map(({ offer, offerIndex }) => (
                        <option key={offerIndex} value={offerIndex}>
                          {offer.supplierName} · {offer.price == null ? 'цена не указана' : `${offer.price} ${offer.currency ?? 'RUB'}`}
                          {offer.region ? ` · ${offer.region}` : ''}
                          {offer.isAnalogue ? ' · АНАЛОГ' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="rounded border border-slate-800 p-3 md:col-span-2">
                    <div className="text-xs font-medium text-slate-300">Распределить объём между поставщиками (кг)</div>
                    <p className="mt-1 text-xs text-slate-500">Укажите количество из каждого подтверждённого остатка. Сумма должна равняться объёму позиции.</p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {candidates.filter(({ offer }) => typeof offer.stockKg === 'number' && offer.stockConfidence === 'CONFIRMED').map(({ offer, offerIndex }) => (
                        <label key={offerIndex} className="text-xs text-slate-400">
                          {offer.supplierName} · {offer.warehouseName ?? offer.region ?? 'Склад не указан'} · подтверждённый остаток {offer.stockKg} кг
                          <input
                            type="number"
                            min="0"
                            max={offer.stockKg}
                            step="0.001"
                            value={choice.splitQuantities[String(offerIndex)] ?? ''}
                            onChange={(event) => setChoices((current) => ({
                              ...current,
                              [line.id]: {
                                ...choice,
                                splitQuantities: { ...choice.splitQuantities, [String(offerIndex)]: event.target.value },
                              },
                            }))}
                            className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                            placeholder="0"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                  <label className="text-xs text-slate-400">
                    Причина выбора
                    <select
                      value={choice.reason}
                      onChange={(event) => setChoices((current) => ({
                        ...current,
                        [line.id]: { ...choice, reason: event.target.value },
                      }))}
                      className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    >
                      {reasons.map((reason) => (
                        <option key={reason.value} value={reason.value}>{reason.label}</option>
                      ))}
                    </select>
                  </label>
                  {(selectedOffer?.isAnalogue || splitHasAnalogue) && (
                    <label className="flex items-start gap-2 text-xs text-amber-300 md:col-span-2">
                      <input
                        type="checkbox"
                        checked={choice.approveAnalogue}
                        onChange={(event) => setChoices((current) => ({
                          ...current,
                          [line.id]: { ...choice, approveAnalogue: event.target.checked },
                        }))}
                        className="mt-0.5"
                      />
                      Подтверждаю выбор технического аналога и принимаю необходимость его согласования.
                    </label>
                  )}
                  {choice.reason === 'other' && (
                    <label className="text-xs text-slate-400 md:col-span-2">
                      Комментарий
                      <input
                        maxLength={1000}
                        value={choice.comment}
                        onChange={(event) => setChoices((current) => ({
                          ...current,
                          [line.id]: { ...choice, comment: event.target.value },
                        }))}
                        className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                        placeholder="Почему выбран этот вариант?"
                      />
                    </label>
                  )}
                  <div className="md:col-span-2">
                    <button
                      type="button"
                      onClick={() => void save(line)}
                      disabled={(!choice.offerIndex && !hasSplit) || ((selectedOffer?.isAnalogue === true || splitHasAnalogue) && !choice.approveAnalogue) || savingLine === line.id}
                      className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium disabled:opacity-50"
                    >
                      {savingLine === line.id ? 'Сохраняем…' : saved ? 'Обновить выбор' : 'Подтвердить выбор'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {error && <p className="mt-3 text-sm text-amber-400">{error}</p>}
    </section>
  );
}
