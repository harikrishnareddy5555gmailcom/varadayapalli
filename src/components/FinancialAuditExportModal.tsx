import React, { useState, useMemo } from 'react';
import {
  FileText, FileSpreadsheet, Printer, Download, X,
  Calendar, CheckCircle, IndianRupee, TrendingUp, TrendingDown,
  Building2, Award, ArrowUpRight, ArrowDownRight, Filter, Eye
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { downloadFile } from '@/lib/download';
import { formatIndiaDate, formatIndiaDateTime } from '@/lib/dateTime';
import { toast } from 'sonner';
import { useOverlayBackNavigation } from '@/hooks/useOverlayBackNavigation';

export type AuditCampaign = {
  id: string;
  title: string;
  target_amount: number | null;
};

export type AuditDonation = {
  id: string;
  donor_name: string;
  amount: number;
  date: string;
  payment_method: string;
  campaign_id: string | null;
  notes: string | null;
  is_anonymous?: boolean;
};

export type AuditExpense = {
  id: string;
  description: string;
  amount: number;
  date: string;
  category: string;
  notes: string | null;
  project_id?: string | null;
};

interface FinancialAuditExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  villageName: string;
  campaigns: AuditCampaign[];
  donations: AuditDonation[];
  expenses: AuditExpense[];
}

const fmtCurrency = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

export const FinancialAuditExportModal: React.FC<FinancialAuditExportModalProps> = ({
  isOpen,
  onClose,
  villageName = 'Varadayapalli',
  campaigns = [],
  donations = [],
  expenses = [],
}) => {
  const [period, setPeriod] = useState<'all' | 'month' | 'quarter'>('all');
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<'preview' | 'export'>('preview');

  useOverlayBackNavigation(isOpen, onClose, 'financial-audit-export');

  // ── Filter Data ─────────────────────────────────────────────────────────────
  const filteredData = useMemo(() => {
    const now = new Date();
    let minDate: Date | null = null;

    if (period === 'month') {
      minDate = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (period === 'quarter') {
      minDate = new Date(now.getFullYear(), now.getMonth() - 3, 1);
    }

    let filteredDonations = donations.filter((d) => {
      if (minDate && new Date(d.date) < minDate) return false;
      if (selectedCampaignId !== 'all' && d.campaign_id !== selectedCampaignId) return false;
      return true;
    });

    let filteredExpenses = expenses.filter((e) => {
      if (minDate && new Date(e.date) < minDate) return false;
      return true;
    });

    const totalCollected = filteredDonations.reduce((sum, d) => sum + Number(d.amount), 0);
    const totalSpent = filteredExpenses.reduce((sum, e) => sum + Number(e.amount), 0);
    const netBalance = totalCollected - totalSpent;

    return {
      donations: filteredDonations,
      expenses: filteredExpenses,
      totalCollected,
      totalSpent,
      netBalance,
    };
  }, [donations, expenses, period, selectedCampaignId]);

  // ── Generate CSV Export ──────────────────────────────────────────────────────
  const handleExportCsv = () => {
    try {
      const rows: string[][] = [];
      const timestamp = formatIndiaDateTime(new Date());

      // Title & Summary Block
      rows.push([`VILLAGE FINANCIAL AUDIT STATEMENT - ${villageName.toUpperCase()}`]);
      rows.push([`Report Generated: ${timestamp}`]);
      rows.push([`Period Filter: ${period === 'all' ? 'All Time' : period === 'month' ? 'This Month' : 'Last 3 Months'}`]);
      rows.push([]);
      rows.push(['FINANCIAL OVERVIEW']);
      rows.push(['Total Collections (INR)', String(filteredData.totalCollected)]);
      rows.push(['Total Expenditures (INR)', String(filteredData.totalSpent)]);
      rows.push(['Net Available Balance (INR)', String(filteredData.netBalance)]);
      rows.push([]);

      // Section 1: Itemized Collections
      rows.push(['COLLECTIONS / DONATIONS LEDGER']);
      rows.push(['Date', 'Donor Name', 'Amount (INR)', 'Payment Method', 'Campaign ID / Notes']);
      filteredData.donations.forEach((d) => {
        rows.push([
          formatIndiaDate(d.date),
          d.is_anonymous ? 'Anonymous' : `"${d.donor_name.replace(/"/g, '""')}"`,
          String(d.amount),
          d.payment_method.toUpperCase(),
          `"${(d.notes || 'General Fund').replace(/"/g, '""')}"`,
        ]);
      });
      rows.push([]);

      // Section 2: Itemized Expenses
      rows.push(['EXPENDITURE / EXPENSES LEDGER']);
      rows.push(['Date', 'Description', 'Category', 'Amount (INR)', 'Notes']);
      filteredData.expenses.forEach((e) => {
        rows.push([
          formatIndiaDate(e.date),
          `"${e.description.replace(/"/g, '""')}"`,
          e.category,
          String(e.amount),
          `"${(e.notes || '-').replace(/"/g, '""')}"`,
        ]);
      });

      const csvContent = rows.map((r) => r.join(',')).join('\n');
      const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });

      void downloadFile(
        URL.createObjectURL(blob),
        `Financial_Audit_${villageName}_${formatIndiaDate(new Date()).replace(/\s+/g, '_')}.csv`
      );

      toast.success('Financial Audit CSV generated successfully!');
    } catch (err) {
      console.error('CSV Export Error:', err);
      toast.error('Failed to generate CSV file');
    }
  };

  // ── Print PDF Statement ─────────────────────────────────────────────────────
  const handlePrintPdf = () => {
    window.print();
  };

  if (!isOpen) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[92vh] flex flex-col p-0 gap-0 overflow-hidden bg-background border-border">
        {/* Header (Non-printable) */}
        <DialogHeader className="px-5 py-4 border-b border-border bg-card flex flex-row items-center justify-between space-y-0 print:hidden select-none">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <FileText size={20} />
            </div>
            <div>
              <DialogTitle className="text-base font-bold leading-tight">
                గ్రామ నిధుల సారాంశం & ఆడిట్ నివేదిక
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Financial Audit Statement Export • {villageName}
              </p>
            </div>
          </div>
        </DialogHeader>

        {/* Filter Toolbar (Non-printable) */}
        <div className="px-5 py-3 border-b border-border bg-muted/40 flex flex-wrap items-center justify-between gap-3 print:hidden select-none">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Period Selector */}
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Calendar size={14} />
              <span>కాల వ్యవధి:</span>
            </div>
            <Select value={period} onValueChange={(val: any) => setPeriod(val)}>
              <SelectTrigger className="h-8 text-xs w-[130px] bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">అన్నీ (All Time)</SelectItem>
                <SelectItem value="month">ఈ నెల (This Month)</SelectItem>
                <SelectItem value="quarter">గత 3 నెలలు (3 Months)</SelectItem>
              </SelectContent>
            </Select>

            {/* Campaign Filter */}
            {campaigns.length > 0 && (
              <Select value={selectedCampaignId} onValueChange={setSelectedCampaignId}>
                <SelectTrigger className="h-8 text-xs w-[160px] bg-background">
                  <SelectValue placeholder="All Campaigns" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">అన్ని చందాలు (All)</SelectItem>
                  {campaigns.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {/* Export Action Buttons */}
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1.5 bg-background"
              onClick={handleExportCsv}
            >
              <FileSpreadsheet size={14} className="text-emerald-600 dark:text-emerald-400" />
              <span>Export CSV</span>
            </Button>
            <Button
              variant="default"
              size="sm"
              className="h-8 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white"
              onClick={handlePrintPdf}
            >
              <Printer size={14} />
              <span>Print / PDF</span>
            </Button>
          </div>
        </div>

        {/* Printable / Preview Content Area */}
        <div className="flex-1 overflow-auto p-6 space-y-6 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 print:p-0 print:overflow-visible print:bg-white print:text-black">
          {/* Printable Header */}
          <div className="border-b border-slate-300 dark:border-slate-800 pb-4 text-center">
            <div className="flex items-center justify-center gap-2 mb-1">
              <span className="text-2xl">🏛️</span>
              <h1 className="text-xl font-bold tracking-tight">
                {villageName} నిధుల లెక్కల ఆడిట్ నివేదిక
              </h1>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 font-medium">
              VILLAGE FINANCIAL AUDIT STATEMENT & BALANCES LEDGER
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Report Generated: {formatIndiaDateTime(new Date())} • Filter Period:{' '}
              {period === 'all' ? 'All Time' : period === 'month' ? 'This Month' : 'Last 3 Months'}
            </p>
          </div>

          {/* Financial Summary Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Total Collected */}
            <div className="p-3.5 sm:p-4 rounded-xl border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50/50 dark:bg-emerald-500/10 min-w-0 overflow-hidden print:border-slate-300">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] sm:text-xs font-semibold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider break-words leading-tight">
                  సేకరించినవి (Collected)
                </span>
                <ArrowUpRight size={18} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              </div>
              <p className="text-xl sm:text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-1.5 truncate">
                {fmtCurrency(filteredData.totalCollected)}
              </p>
              <p className="text-[10px] text-emerald-600/80 dark:text-emerald-400/70 mt-1 truncate">
                {filteredData.donations.length} నిధుల సేకరణల నమోదులు
              </p>
            </div>

            {/* Total Spent */}
            <div className="p-3.5 sm:p-4 rounded-xl border border-red-200 dark:border-red-500/20 bg-red-50/50 dark:bg-red-500/10 min-w-0 overflow-hidden print:border-slate-300">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] sm:text-xs font-semibold text-red-800 dark:text-red-300 uppercase tracking-wider break-words leading-tight">
                  ఖర్చు చేసినవి (Expenditures)
                </span>
                <ArrowDownRight size={18} className="text-red-600 dark:text-red-400 shrink-0" />
              </div>
              <p className="text-xl sm:text-2xl font-black text-red-700 dark:text-red-400 mt-1.5 truncate">
                {fmtCurrency(filteredData.totalSpent)}
              </p>
              <p className="text-[10px] text-red-600/80 dark:text-red-400/70 mt-1 truncate">
                {filteredData.expenses.length} ఖర్చుల రసీదులు నమోదు
              </p>
            </div>

            {/* Net Available Balance */}
            <div className="p-3.5 sm:p-4 rounded-xl border border-blue-200 dark:border-blue-500/20 bg-blue-50/50 dark:bg-blue-500/10 min-w-0 overflow-hidden print:border-slate-300">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] sm:text-xs font-semibold text-blue-800 dark:text-blue-300 uppercase tracking-wider break-words leading-tight">
                  నికర నిల్వ (Net Balance)
                </span>
                <IndianRupee size={18} className="text-blue-600 dark:text-blue-400 shrink-0" />
              </div>
              <p
                className={`text-xl sm:text-2xl font-black mt-1.5 truncate ${
                  filteredData.netBalance >= 0
                    ? 'text-blue-700 dark:text-blue-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {fmtCurrency(filteredData.netBalance)}
              </p>
              <p className="text-[10px] text-blue-600/80 dark:text-blue-400/70 mt-1 truncate">
                ప్రస్తుతం బ్యాంకు / చేతిలో ఉన్న నిల్వ
              </p>
            </div>
          </div>

          {/* Section 1: Itemized Collections Table */}
          <div className="space-y-2">
            <h3 className="text-sm font-bold flex items-center gap-2 text-slate-800 dark:text-slate-200 border-b pb-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              1. విరాళాలు మరియు చందాల జాబితా (Collections Ledger)
            </h3>
            {filteredData.donations.length === 0 ? (
              <p className="text-xs text-slate-500 italic py-2">ఈ కాలవ్యవధిలో ఎటువంటి విరాళాల నమోదులు లేవు.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse border border-slate-200 dark:border-slate-800">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 font-semibold text-slate-700 dark:text-slate-300">
                      <th className="p-2.5 border-r border-slate-200 dark:border-slate-800">తేదీ (Date)</th>
                      <th className="p-2.5 border-r border-slate-200 dark:border-slate-800">దాత పేరు (Donor)</th>
                      <th className="p-2.5 border-r border-slate-200 dark:border-slate-800">చెల్లింపు పద్ధతి</th>
                      <th className="p-2.5 border-r border-slate-200 dark:border-slate-800">గమనిక / చందా</th>
                      <th className="p-2.5 text-right font-bold">మొత్తం (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredData.donations.map((d, i) => (
                      <tr
                        key={d.id}
                        className={
                          i % 2 === 0
                            ? 'bg-white dark:bg-slate-950'
                            : 'bg-slate-50/60 dark:bg-slate-900/40'
                        }
                      >
                        <td className="p-2 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap">
                          {formatIndiaDate(d.date)}
                        </td>
                        <td className="p-2 border-r border-slate-200 dark:border-slate-800 font-medium">
                          {d.is_anonymous ? 'అజ్ఞాత (Anonymous)' : d.donor_name}
                        </td>
                        <td className="p-2 border-r border-slate-200 dark:border-slate-800 uppercase font-mono text-[11px]">
                          {d.payment_method}
                        </td>
                        <td className="p-2 border-r border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                          {d.notes || 'సాధారణ నిధి (General Fund)'}
                        </td>
                        <td className="p-2 text-right font-bold text-emerald-700 dark:text-emerald-400">
                          {fmtCurrency(Number(d.amount))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Section 2: Itemized Expenditures Table */}
          <div className="space-y-2 pt-2">
            <h3 className="text-sm font-bold flex items-center gap-2 text-slate-800 dark:text-slate-200 border-b pb-1">
              <span className="w-2 h-2 rounded-full bg-red-500" />
              2. గ్రామీణ ఖర్చుల సారాంశం (Expenditures Ledger)
            </h3>
            {filteredData.expenses.length === 0 ? (
              <p className="text-xs text-slate-500 italic py-2">ఈ కాలవ్యవధిలో ఎటువంటి ఖర్చుల నమోదులు లేవు.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse border border-slate-200 dark:border-slate-800">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 font-semibold text-slate-700 dark:text-slate-300">
                      <th className="p-2.5 border-r border-slate-200 dark:border-slate-800">తేదీ (Date)</th>
                      <th className="p-2.5 border-r border-slate-200 dark:border-slate-800">ఖర్చు వివరము (Description)</th>
                      <th className="p-2.5 border-r border-slate-200 dark:border-slate-800">వర్గం (Category)</th>
                      <th className="p-2.5 border-r border-slate-200 dark:border-slate-800">గమనికలు</th>
                      <th className="p-2.5 text-right font-bold">మొత్తం (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredData.expenses.map((e, i) => (
                      <tr
                        key={e.id}
                        className={
                          i % 2 === 0
                            ? 'bg-white dark:bg-slate-950'
                            : 'bg-slate-50/60 dark:bg-slate-900/40'
                        }
                      >
                        <td className="p-2 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap">
                          {formatIndiaDate(e.date)}
                        </td>
                        <td className="p-2 border-r border-slate-200 dark:border-slate-800 font-medium">
                          {e.description}
                        </td>
                        <td className="p-2 border-r border-slate-200 dark:border-slate-800">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-medium">
                            {e.category}
                          </span>
                        </td>
                        <td className="p-2 border-r border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                          {e.notes || '-'}
                        </td>
                        <td className="p-2 text-right font-bold text-red-700 dark:text-red-400">
                          {fmtCurrency(Number(e.amount))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Official Signatures Block (Printable) */}
          <div className="pt-10 grid grid-cols-2 gap-8 text-center text-xs select-none">
            <div className="border-t border-slate-400 pt-3">
              <p className="font-bold text-slate-800 dark:text-slate-200">
                గ్రామ నిధుల పర్యవేక్షణ కమిటీ సంతకం
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">Fund Oversight Committee Signature</p>
            </div>
            <div className="border-t border-slate-400 pt-3">
              <p className="font-bold text-slate-800 dark:text-slate-200">
                వరదయపల్లి గ్రామ అడ్మినిస్ట్రేటర్ / ఆడిటర్ సంతకం
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">Village Administrator / Auditor Signature</p>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default FinancialAuditExportModal;
