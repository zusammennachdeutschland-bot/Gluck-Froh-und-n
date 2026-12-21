import React, { useRef, useState, useMemo } from 'react';
import { useApp } from '../../../context/AppContext';
import { X, Save, Plus, Trash2, Edit2, ShieldAlert, ArrowLeftRight, Check, Tag } from 'lucide-react';
import { FinanceCategory } from '../../../types';
import { inAppToast } from '../../../shared/inAppDialog';
import { financeCategoryDeletionBlockers, financeCategoryParentBlockReason, isDuplicateFinanceCategoryName } from '../../../services/financeService';

// Review23 round21: variant stored tokens / flag spellings / boolean
// money must read as canonical (boolean is not 1 EGP).
const TOK35: Record<string, string> = { 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'غير مدفوع': 'not_paid', 'مكتملة': 'completed', 'مكتمل': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مصروف': 'expense', 'مصروفات': 'expense', 'دخل': 'income', 'تحويل': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'بنك': 'bank', 'محفظة': 'wallet', 'استثمار': 'investment', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'سنوي': 'yearly', 'يومي': 'daily', 'باقة': 'package', 'بالحصة': 'per_lesson', canceled: 'cancelled' };
const normTok21 = (v: unknown): string => { const t = typeof v === 'string' ? v.trim().toLowerCase() : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
const boolish21 = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
const stamp21 = (v: unknown): boolean => (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== '' && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase()));
// R32: ONE gone-row reading — raw/boolish .deleted alone hid live
// deleted:'false' rows and let isDeleted/deletedAt/archivedAt/
// Arabic-status tombstones bill, count and export.
const isGone21 = (x: any): boolean => !!x && (boolish21(x.deleted) || boolish21(x.isDeleted)
  || stamp21(x.deletedAt) || stamp21(x.archivedAt)
  || ['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normTok21(x.status))
  || boolish21(x.archived) || boolish21(x.isArchived));
const isArchived21 = (x: any): boolean => !!x
  && (['archived', 'مؤرشف'].includes(normTok21(x.status)) || boolish21(x.archived) || boolish21(x.isArchived) || stamp21(x.archivedAt));
const isActive21 = (v: unknown): boolean =>
  !(v === false || v === 0
    || (typeof v === 'string' && ['false', 'no', 'off', 'n', '0'].includes(v.trim().toLowerCase())));
const money21 = (v: unknown): number => {
  // R32: Arabic-Indic/grouped/currency money is real; boolean is 0.
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v !== 'string') return 0;
  const t = v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/٬/g, ',').replace(/٫/g, '.').replace(/[\s\u00a0\u202f]/g, '')
    .replace(/(EGP|LE|جنيه|ج\.?م\.?)/gi, '');
  if (!t) return 0;
  const norm = /^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, '')
    : /^[-+]?\d+,\d{1,2}$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, '');
  const n = Number(norm);
  return Number.isFinite(n) ? n : 0;
};


interface Props {
  onClose: () => void;
}

export const FinanceCategoryManagerModal: React.FC<Props> = ({ onClose }) => {
  const { _t, language, financeCategories, addFinanceCategory, updateFinanceCategory, financeTransactions, financeRecurring, financeInstallments } = useApp();

  const [activeTab, setActiveTab] = useState<'expense' | 'income'>('expense');
  const [editingId, setEditingId] = useState<string | null>(null);
  
  // New/Edit state
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('🏷️');
  const [parentId, setParentId] = useState('');

  const relevantCategories = useMemo(() =>
    // round22 variant type
    financeCategories.filter(c => normTok21(c.type) === activeTab && !isGone21(c)),
  [financeCategories, activeTab]);

  // Review18 #20: a subcategory whose parent was deleted (legacy
  // orphan) surfaces as a top-level row instead of vanishing from
  // the manager entirely.
  const parents = useMemo(() => relevantCategories.filter(
    c => !c.parentId || !relevantCategories.some(p => p.id === c.parentId)
  ), [relevantCategories]);
  const getSubcategories = (parent: string) => relevantCategories.filter(c => c.parentId === parent);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setIcon('🏷️');
    setParentId('');
  };

  const handleEdit = (cat: FinanceCategory) => {
    setEditingId(cat.id);
    setName(cat.name);
    setIcon(cat.icon || '🏷️');
    setParentId(cat.parentId || '');
  };

  const savingRef = useRef(false);
  const handleSave = () => {
    if (!name.trim() || savingRef.current) return;
    // Team14: no third level (parent with subcategories reparented /
    // subcategory chosen as parent vanished from every list), and no
    // duplicate names splitting totals.
    const parentBlock = financeCategoryParentBlockReason(financeCategories, editingId, parentId || undefined, activeTab);
    if (parentBlock) {
      inAppToast(_t('لا يمكن وضع هذا التصنيف تحت تصنيف آخر — له تصنيفات فرعية أو التصنيف الرئيسي غير صالح.', 'This category cannot be nested there — it has subcategories or the parent is not a main category.', 'Diese Kategorie kann dort nicht eingeordnet werden.'));
      return;
    }
    if (isDuplicateFinanceCategoryName(financeCategories, {
      name, type: activeTab, parentId: parentId || undefined, excludeId: editingId || undefined,
    })) {
      inAppToast(_t('يوجد تصنيف بنفس الاسم بالفعل في هذا المستوى.', 'A category with this name already exists at this level.', 'Eine Kategorie mit diesem Namen existiert bereits.'));
      return;
    }
    savingRef.current = true;
    setTimeout(() => { savingRef.current = false; }, 600);
    if (editingId) {
      updateFinanceCategory(editingId, {
        name: name.trim(),
        icon,
        parentId: parentId || undefined
      });
    } else {
      addFinanceCategory({
        name: name.trim(),
        icon,
        type: activeTab,
        parentId: parentId || undefined,
        isActive: true
      });
    }
    resetForm();
  };

  const handleToggleActive = (id: string, current: boolean) => {
    updateFinanceCategory(id, { isActive: !current });
  };

  const handleDelete = (id: string) => {
    // Review18 #20: transactions are not the only reference — a live
    // recurring bill / installment pointing at the category, or a
    // live subcategory under it, would be orphaned by deletion
    // (paying the bill later minted a tx on a deleted category; the
    // subcategory vanished from this manager). Any reference means
    // deactivate instead, exactly like the transaction rule.
    const blockers = financeCategoryDeletionBlockers(id, {
      transactions: financeTransactions,
      recurring: financeRecurring,
      installments: financeInstallments,
      categories: financeCategories,
    });
    if (blockers.length > 0) {
      inAppToast(_t('لا يمكن حذف هذا التصنيف لارتباطه بمعاملات أو فواتير متكررة أو أقساط أو تصنيفات فرعية، تم إيقافه بدلاً من ذلك.', 'Cannot delete this category as it is used by transactions, recurring bills, installments or subcategories. It has been deactivated instead.', 'Kategorie wird von Transaktionen, wiederkehrenden Rechnungen, Raten oder Unterkategorien verwendet und deaktiviert.'));
      updateFinanceCategory(id, { isActive: false });
    } else {
      updateFinanceCategory(id, { deleted: true, isActive: false });
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-2 sm:p-4">
      <div className="bg-surface rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        
        <div className="flex items-center justify-between px-3.5 py-2.5 sm:p-4 border-b border-surface-border shrink-0">
          <h3 className="text-xs sm:text-base font-bold flex items-center gap-2 truncate">
            <Tag className="w-4 h-4 sm:w-5 sm:h-5 text-primary shrink-0" />
            <span className="truncate">{_t('إدارة التصنيفات', 'Manage Categories', 'Kategorien verwalten')}</span>
          </h3>
          <button aria-label={_t('إغلاق', 'Close', 'Schließen')} onClick={onClose} className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center w-11 h-11 shrink-0 flex items-center justify-center hover:bg-surface-hover rounded-lg text-text-muted cursor-pointer">
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>
        
        {/* Type Switcher */}
        <div className="px-3.5 py-2 sm:p-4 border-b border-surface-border shrink-0">
          <div className="flex p-1 bg-surface-hover rounded-xl">
            <button
              onClick={() => { setActiveTab('expense'); resetForm(); }}
              className={`flex-1 py-2 text-sm font-bold rounded-lg transition-colors ${activeTab === 'expense' ? 'bg-surface shadow text-red-500' : 'text-text-muted'}`}
            >
              {_t('مصروفات', 'Expenses', 'Ausgaben')}
            </button>
            <button
              onClick={() => { setActiveTab('income'); resetForm(); }}
              className={`flex-1 py-2 text-sm font-bold rounded-lg transition-colors ${activeTab === 'income' ? 'bg-surface shadow text-emerald-500' : 'text-text-muted'}`}
            >
              {_t('إيرادات', 'Income', 'Einnahmen')}
            </button>
          </div>
        </div>

        <div className="flex flex-col md:flex-row flex-1 overflow-hidden">
          
          {/* Category List */}
          <div className="w-full md:w-1/2 border-r border-surface-border overflow-y-auto p-2 space-y-4">
            {parents.map(parent => (
              <div key={parent.id} className="bg-surface-hover rounded-xl p-2 border border-surface-border shadow-2xs">
                <div className={`flex items-center justify-between p-2 rounded-lg ${!isActive21(parent.isActive) ? 'opacity-50 grayscale' : ''}`}>
                  <div className="flex items-center gap-3">
                    <span className="text-xl">{parent.icon || '📁'}</span>
                    <div>
                      <span className="text-sm font-bold">{parent.name}</span>
                      {!isActive21(parent.isActive) && <span className="text-[10px] bg-rose-500/10 text-rose-500 px-1.5 py-0.5 rounded ml-2">{_t('غير نشط', 'Inactive', 'Inaktiv')}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => handleToggleActive(parent.id, isActive21(parent.isActive))} className="w-11 h-11 shrink-0 flex items-center justify-center text-text-muted hover:text-primary rounded-lg" title={_t('تفعيل/تعطيل', 'Toggle active', 'Aktivieren/Deaktivieren')}>
                      {isActive21(parent.isActive) ? <Check className="w-4 h-4 text-emerald-500" /> : <X className="w-4 h-4 text-rose-500" />}
                    </button>
                    <button onClick={() => handleEdit(parent)} className="w-11 h-11 shrink-0 flex items-center justify-center text-text-muted hover:text-primary rounded-lg">
                      <Edit2 className="w-4 h-4" />
                    </button>
                    {!parent.isDefault && (
                      <button onClick={() => handleDelete(parent.id)} className="w-11 h-11 shrink-0 flex items-center justify-center text-rose-500 hover:bg-rose-500/10 rounded-lg">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
                
                {/* Subcategories */}
                <div className="mt-1 ml-6 pl-2 border-l-2 border-surface-border space-y-1">
                  {getSubcategories(parent.id).map(sub => (
                    <div key={sub.id} className={`flex items-center justify-between p-1.5 rounded-lg hover:bg-surface ${!isActive21(sub.isActive) ? 'opacity-50 grayscale' : ''}`}>
                      <div className="flex items-center gap-2">
                        <span className="text-base">{sub.icon || '🏷️'}</span>
                        <span className="text-xs font-medium">{sub.name}</span>
                        {!isActive21(sub.isActive) && <span className="text-[9px] bg-rose-500/10 text-rose-500 px-1 py-0.5 rounded">{_t('غير نشط', 'Inactive', 'Inaktiv')}</span>}
                      </div>
                      <div className="flex items-center gap-1 opacity-50 hover:opacity-100">
                        <button onClick={() => handleToggleActive(sub.id, isActive21(sub.isActive))} className="w-11 h-11 shrink-0 flex items-center justify-center text-text-muted hover:text-primary rounded-lg">
                           {isActive21(sub.isActive) ? <Check className="w-3 h-3 text-emerald-500" /> : <X className="w-3 h-3 text-rose-500" />}
                        </button>
                        <button onClick={() => handleEdit(sub)} className="w-11 h-11 shrink-0 flex items-center justify-center text-text-muted hover:text-primary rounded-lg">
                          <Edit2 className="w-3 h-3" />
                        </button>
                        {!sub.isDefault && (
                          <button onClick={() => handleDelete(sub.id)} className="w-11 h-11 shrink-0 flex items-center justify-center text-rose-500 hover:bg-rose-500/10 rounded-lg">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Edit / Add Form */}
          <div className="w-full md:w-1/2 p-4 bg-surface-hover overflow-y-auto">
            <h4 className="text-sm font-bold text-text-main mb-4 border-b border-surface-border pb-2">
              {editingId ? _t('تعديل تصنيف', 'Edit Category', 'Kategorie bearbeiten') : _t('إضافة تصنيف جديد', 'Add New Category', 'Neue Kategorie')}
            </h4>
            
            <div className="space-y-4">
              <div>
                <label htmlFor="fld-financecategorymanagermodal-1" className="block text-xs font-bold text-text-muted mb-1.5">{_t('الاسم', 'Name', 'Name')}</label>
                <input id="fld-financecategorymanagermodal-1" 
                  type="text" 
                  value={name} 
                  onChange={e => setName(e.target.value)} 
                  placeholder={_t('اسم التصنيف...', 'Category name...', 'Kategoriename...')}
                  className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
                />
              </div>

              <div>
                <label htmlFor="fld-financecategorymanagermodal-2" className="block text-xs font-bold text-text-muted mb-1.5">{_t('أيقونة (اختياري)', 'Icon (Optional)', 'Symbol (Optional)')}</label>
                <input id="fld-financecategorymanagermodal-2" 
                  type="text" 
                  value={icon} 
                  onChange={e => setIcon(e.target.value)} 
                  placeholder="🏠"
                  className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
                />
                <p className="text-[10px] text-text-muted mt-1">{_t('يمكنك استخدام Emojis 🚗 🍔 💡', 'You can use emojis 🚗 🍔 💡', 'Sie können Emojis verwenden 🚗 🍔 💡')}</p>
              </div>

              <div>
                <label htmlFor="fld-financecategorymanagermodal-3" className="block text-xs font-bold text-text-muted mb-1.5">{_t('تصنيف رئيسي (اختياري)', 'Parent Category (Optional)', 'Hauptkategorie (Optional)')}</label>
                <select id="fld-financecategorymanagermodal-3" 
                  value={parentId} 
                  onChange={e => setParentId(e.target.value)}
                  className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
                >
                  <option value="">-- {_t('بدون (تصنيف رئيسي)', 'None (Main Category)', 'Keine (Hauptkategorie)')} --</option>
                  {relevantCategories.filter(p => p.id !== editingId && (!p.parentId || p.id === parentId)).map(p => (
                    <option key={p.id} value={p.id}>{p.icon} {p.name}</option>
                  ))}
                </select>
              </div>

              <div className="flex gap-2 pt-2">
                {editingId && (
                  <button 
                    onClick={resetForm}
                    className="flex-1 py-2 bg-surface border border-surface-border text-text-muted rounded-xl font-bold hover:bg-surface-hover"
                  >
                    {_t('إلغاء', 'Cancel', 'Abbrechen')}
                  </button>
                )}
                <button 
                  onClick={handleSave} 
                  disabled={!name.trim()}
                  className="flex-1 flex items-center justify-center gap-2 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl font-bold disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {_t('حفظ', 'Save', 'Speichern')}
                </button>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};
