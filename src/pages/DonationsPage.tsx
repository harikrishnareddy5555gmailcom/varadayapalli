// import React, { useState, useRef, useCallback } from 'react';
// import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
// import {
//   DollarSign, Plus, TrendingDown, TrendingUp,
//   Lock, Unlock, QrCode, Smartphone, Banknote, Camera,
//   Target, Users, ChevronDown, ChevronUp, Image, X, Loader2, CheckCircle,
//   CreditCard, Upload, ZoomIn, ChevronLeft, ChevronRight
// } from 'lucide-react';
// import { supabase } from '@/services/supabaseService';
// import { useAuth } from '@/contexts/AuthContext';
// import { useVillage } from '@/contexts/VillageContext';
// import { Button } from '@/components/ui/button';
// import { Input } from '@/components/ui/input';
// import { Label } from '@/components/ui/label';
// import { Textarea } from '@/components/ui/textarea';
// import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
// import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
// import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
// import { Badge } from '@/components/ui/badge';
// import { Progress } from '@/components/ui/progress';
// import { toast } from 'sonner';
// import { format } from 'date-fns';
// import { cn } from '@/lib/utils';
// import { compressImage } from '@/lib/imageCompression';

// const fmt = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

// // ─── Types ───────────────────────────────────────────────────────────────────
// type Campaign = {
//   id: string; title: string; description: string | null;
//   target_amount: number | null; is_active: boolean;
//   image_urls: string[] | null; created_at: string; village_id: string;
// };
// type Donation = {
//   id: string; donor_name: string; amount: number; date: string;
//   payment_method: string; proof_url: string | null; is_anonymous: boolean;
//   campaign_id: string | null; notes: string | null;
// };
// type Expense = {
//   id: string; description: string; amount: number; date: string;
//   category: string; proof_url: string | null; notes: string | null;
// };

// const PAYMENT_METHODS = [
//   { value: 'cash',    label: 'Cash',    icon: <Banknote size={16} /> },
//   { value: 'upi',     label: 'UPI',     icon: <Smartphone size={16} /> },
//   { value: 'scanner', label: 'QR Scan', icon: <QrCode size={16} /> },
// ];

// const EXPENSE_CATEGORIES = [
//   'General', 'Construction', 'Materials', 'Labour', 'Transport',
//   'Food & Refreshments', 'Religious', 'Medical', 'Education', 'Other'
// ];

// // ─── Main Component ───────────────────────────────────────────────────────────
// const DonationsPage: React.FC = () => {
//   const { profile, role } = useAuth();
//   const { currentVillage, refreshVillage } = useVillage();
//   const qc = useQueryClient();
//   const isAdmin = role === 'admin' || role === 'super_admin';
//   const isSuperAdmin = role === 'super_admin';

//   const [showAddDonation, setShowAddDonation] = useState(false);
//   const [showAddExpense, setShowAddExpense] = useState(false);
//   const [showCreateCampaign, setShowCreateCampaign] = useState(false);
//   const [selectedCampaign, setSelectedCampaign] = useState<Campaign | null>(null);
//   const [expandedCampaignId, setExpandedCampaignId] = useState<string | null>(null);
//   // Lightbox state — shared across all image previews
//   const [lightbox, setLightbox] = useState<{ images: string[]; index: number } | null>(null);
//   const openLightbox = (url: string) => setLightbox({ images: [url], index: 0 });

//   const villageId = currentVillage?.id;
//   const donationsEnabled = (currentVillage as any)?.donations_enabled ?? false;
//   const upiId = (currentVillage as any)?.upi_id ?? null;
//   const qrCodeUrl = (currentVillage as any)?.qr_code_url ?? null;

//   // ─── Queries ───────────────────────────────────────────────────────────────
//   const { data: campaigns = [] } = useQuery<Campaign[]>({
//     queryKey: ['donation-campaigns', villageId],
//     queryFn: async () => {
//       const { data } = await (supabase as any)
//         .from('donation_campaigns')
//         .select('*')
//         .eq('village_id', villageId!)
//         .order('created_at', { ascending: false });
//       return data ?? [];
//     },
//     enabled: !!villageId && donationsEnabled,
//   });

//   const { data: donations = [], isLoading: loadingDonations } = useQuery<Donation[]>({
//     queryKey: ['donations', villageId],
//     queryFn: async () => {
//       const { data, error } = await supabase
//         .from('donations')
//         .select('*')
//         .eq('village_id', villageId!)
//         .order('date', { ascending: false });
//       if (error) throw error;
//       return (data ?? []) as Donation[];
//     },
//     enabled: !!villageId && donationsEnabled,
//   });

//   const { data: expenses = [], isLoading: loadingExpenses } = useQuery<Expense[]>({
//     queryKey: ['expenses', villageId],
//     queryFn: async () => {
//       const { data, error } = await supabase
//         .from('expenses')
//         .select('*')
//         .eq('village_id', villageId!)
//         .order('date', { ascending: false });
//       if (error) throw error;
//       return (data ?? []) as Expense[];
//     },
//     enabled: !!villageId,
//   });

//   const totalDonations = donations.reduce((s, d) => s + Number(d.amount), 0);
//   const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount), 0);
//   const balance = totalDonations - totalExpenses;

//   // ─── Mutations ─────────────────────────────────────────────────────────────
//   const toggleDonationsMutation = useMutation({
//     mutationFn: async (enable: boolean) => {
//       const { error } = await (supabase as any)
//         .from('villages')
//         .update({ donations_enabled: enable })
//         .eq('id', villageId!);
//       if (error) throw error;
//     },
//     onSuccess: async (_, enable) => {
//       await refreshVillage();
//       qc.invalidateQueries({ queryKey: ['villages'] });
//       toast.success(enable ? 'Donation system enabled' : 'Donation system disabled');
//     },
//     onError: () => toast.error('Failed to update setting'),
//   });

//   const addDonationMutation = useMutation({
//     mutationFn: async (data: Record<string, unknown>) => {
//       const { error } = await supabase.from('donations').insert({
//         donor_name: data.donor_name as string,
//         amount: data.amount as number,
//         date: data.date as string,
//         payment_method: data.payment_method as string,
//         proof_url: (data.proof_url as string) || null,
//         campaign_id: (data.campaign_id as string) || null,
//         notes: (data.notes as string) || null,
//         is_anonymous: data.is_anonymous as boolean,
//         village_id: villageId!,
//         added_by: profile!.user_id,
//       } as any);
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ['donations', villageId] });
//       toast.success('Donation recorded! 🙏');
//       setShowAddDonation(false);
//     },
//     onError: (e: Error) => toast.error(e.message),
//   });

//   const addExpenseMutation = useMutation({
//     mutationFn: async (data: Record<string, unknown>) => {
//       const { error } = await supabase.from('expenses').insert({
//         description: data.description as string,
//         amount: data.amount as number,
//         date: data.date as string,
//         category: data.category as string,
//         project_id: (data.project_id as string) || null,
//         notes: (data.notes as string) || null,
//         proof_url: (data.proof_url as string) || null,
//         village_id: villageId!,
//         responsible_admin: profile!.user_id,
//       } as any);
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ['expenses', villageId] });
//       toast.success('Expense added');
//       setShowAddExpense(false);
//     },
//     onError: (e: Error) => toast.error(e.message),
//   });

//   const createCampaignMutation = useMutation({
//     mutationFn: async (data: Record<string, unknown>) => {
//       const { error } = await (supabase as any).from('donation_campaigns').insert({
//         ...data,
//         village_id: villageId!,
//         created_by: profile!.user_id,
//         is_active: true,
//       });
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ['donation-campaigns', villageId] });
//       toast.success('Campaign created!');
//       setShowCreateCampaign(false);
//     },
//     onError: (e: Error) => toast.error(e.message),
//   });

//   const deleteCampaignMutation = useMutation({
//     mutationFn: async (id: string) => {
//       const { error } = await (supabase as any).from('donation_campaigns').delete().eq('id', id);
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ['donation-campaigns', villageId] });
//       toast.success('Campaign removed');
//     },
//   });

//   // ─── Disabled State ─────────────────────────────────────────────────────────
//   if (!donationsEnabled && !isSuperAdmin) {
//     return (
//       <div className="flex flex-col items-center justify-center min-h-[60vh] p-8 text-center">
//         <Lock size={48} className="mb-4 text-muted-foreground" />
//         <h2 className="text-xl font-bold text-foreground mb-2">Donation System Not Active</h2>
//         <p className="text-muted-foreground text-sm">The village admin hasn't enabled the donation system yet.</p>
//       </div>
//     );
//   }

//   if (!donationsEnabled && isSuperAdmin) {
//     return (
//       <div className="flex flex-col items-center justify-center min-h-[60vh] p-8 text-center">
//         <Lock size={48} className="mb-4 text-warning" />
//         <h2 className="text-xl font-bold text-foreground mb-3">Donation System is Disabled</h2>
//         <p className="text-muted-foreground text-sm mb-6 max-w-md">
//           Enable the donation & fund tracking system for this village.
//         </p>
//         <Button className="btn-primary-gradient" onClick={() => toggleDonationsMutation.mutate(true)} disabled={toggleDonationsMutation.isPending}>
//           <Unlock size={16} className="mr-2" /> Enable Donation System
//         </Button>
//       </div>
//     );
//   }

//   const campaignDonations = (cId: string) => donations.filter(d => d.campaign_id === cId);
//   const campaignTotal = (cId: string) => campaignDonations(cId).reduce((s, d) => s + Number(d.amount), 0);

//   return (
//     <div className="p-4 lg:p-6 max-w-4xl mx-auto space-y-6">
//       {/* Header */}
//       <div className="flex items-center justify-between flex-wrap gap-3">
//         <div>
//           <h1 className="text-2xl font-bold text-foreground">Donations & Fund Ledger</h1>
//           <p className="text-muted-foreground text-sm mt-0.5">Transparent public record for {currentVillage?.name}</p>
//         </div>
//         <div className="flex items-center gap-2 flex-wrap">
//           {isSuperAdmin && (
//             <Button variant="outline" size="sm" onClick={() => toggleDonationsMutation.mutate(false)} disabled={toggleDonationsMutation.isPending} className="text-destructive border-destructive/40 hover:bg-destructive/10">
//               <Lock size={14} className="mr-1.5" /> Disable System
//             </Button>
//           )}
//           {isAdmin && (
//             <>
//               <Button size="sm" variant="outline" onClick={() => setShowCreateCampaign(true)}>
//                 <Target size={14} className="mr-1.5" /> New Campaign
//               </Button>
//               <Button size="sm" variant="outline" onClick={() => setShowAddExpense(true)}>
//                 <TrendingDown size={14} className="mr-1.5" /> Add Expense
//               </Button>
//               <Button size="sm" className="btn-primary-gradient" onClick={() => { setSelectedCampaign(null); setShowAddDonation(true); }}>
//                 <Plus size={14} className="mr-1.5" /> Record Donation
//               </Button>
//             </>
//           )}
//         </div>
//       </div>

//       {/* Stats */}
//       <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
//         <StatCard icon={<TrendingUp size={20} />} label="Total Donations" value={fmt(totalDonations)} color="success" />
//         <StatCard icon={<TrendingDown size={20} />} label="Total Expenses" value={fmt(totalExpenses)} color="destructive" />
//         <StatCard icon={<DollarSign size={20} />} label="Balance" value={fmt(balance)} color={balance >= 0 ? 'success' : 'destructive'} />
//       </div>

//       {/* Payment Info (visible to all) */}
//       {(upiId || qrCodeUrl) && (
//         <div className="vcp-card p-4">
//           <h3 className="font-semibold text-foreground mb-3 flex items-center gap-2">
//             <CreditCard size={16} className="text-primary" /> How to Donate
//           </h3>
//           <div className="flex flex-col sm:flex-row gap-4 items-start">
//             {upiId && (
//               <div className="flex items-center gap-3 bg-success/10 rounded-xl px-4 py-3 flex-1">
//                 <Smartphone size={20} className="text-success flex-shrink-0" />
//                 <div>
//                   <p className="text-xs text-muted-foreground">UPI ID</p>
//                   <p className="font-mono font-semibold text-foreground">{upiId}</p>
//                   <p className="text-xs text-muted-foreground mt-0.5">Pay via PhonePe, GPay, Paytm</p>
//                 </div>
//               </div>
//             )}
//             {qrCodeUrl && (
//               <div className="flex flex-col items-center gap-2">
//                 <button
//                   onClick={() => openLightbox(qrCodeUrl)}
//                   className="group relative"
//                   title="Click to enlarge QR code"
//                 >
//                   <img src={qrCodeUrl} alt="UPI QR Code" className="w-28 h-28 rounded-xl border border-border object-contain group-hover:opacity-90 transition-opacity" />
//                   <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
//                     <ZoomIn size={22} className="text-primary drop-shadow-lg" />
//                   </div>
//                 </button>
//                 <p className="text-xs text-muted-foreground">Scan to pay · tap to enlarge</p>
//               </div>
//             )}
//           </div>
//           {!isAdmin && (
//             <p className="text-xs text-muted-foreground mt-3 border-t border-border pt-3">
//               After donating, contact the admin to record your donation with proof screenshot.
//             </p>
//           )}
//         </div>
//       )}

//       {/* Campaigns */}
//       {campaigns.length > 0 && (
//         <div className="space-y-3">
//           <h2 className="font-bold text-foreground text-lg">🎯 Active Campaigns</h2>
//           {campaigns.map(campaign => {
//             const collected = campaignTotal(campaign.id);
//             const target = campaign.target_amount ?? 0;
//             const pct = target > 0 ? Math.min(100, Math.round((collected / target) * 100)) : 0;
//             const isExpanded = expandedCampaignId === campaign.id;
//             const cDonations = campaignDonations(campaign.id);

//             return (
//               <div key={campaign.id} className="vcp-card overflow-hidden">
//                 {/* Campaign images */}
//                 {campaign.image_urls && campaign.image_urls.length > 0 && (
//                   <div className="relative">
//                     {/* Main hero image */}
//                     <div
//                       className="relative h-44 overflow-hidden cursor-pointer"
//                       onClick={() => setLightbox({ images: campaign.image_urls!, index: 0 })}
//                     >
//                       <img
//                         src={campaign.image_urls[0]}
//                         alt={campaign.title}
//                         className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
//                       />
//                       <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
//                       <div className="absolute bottom-0 left-0 p-4">
//                         <h3 className="font-bold text-white text-lg drop-shadow">{campaign.title}</h3>
//                       </div>
//                       {campaign.is_active && (
//                         <Badge className="absolute top-3 right-3 bg-success/90 text-white border-0">Active</Badge>
//                       )}
//                       {campaign.image_urls.length > 1 && (
//                         <div className="absolute bottom-3 right-3 bg-black/60 text-white text-xs px-2 py-1 rounded-full flex items-center gap-1">
//                           <ZoomIn size={10} /> {campaign.image_urls.length} photos
//                         </div>
//                       )}
//                     </div>
//                     {/* Thumbnail strip for extra images */}
//                     {campaign.image_urls.length > 1 && (
//                       <div className="flex gap-1.5 p-2 bg-muted/30">
//                         {campaign.image_urls.map((url, idx) => (
//                           <button
//                             key={idx}
//                             onClick={() => setLightbox({ images: campaign.image_urls!, index: idx })}
//                             className="relative flex-shrink-0 w-14 h-14 rounded-lg overflow-hidden border-2 border-transparent hover:border-primary focus:border-primary transition-all"
//                           >
//                             <img src={url} alt="" className="w-full h-full object-cover" />
//                             <div className="absolute inset-0 hover:bg-primary/10 transition-colors" />
//                           </button>
//                         ))}
//                       </div>
//                     )}
//                   </div>
//                 )}

//                 <div className="p-4">
//                   {(!campaign.image_urls || campaign.image_urls.length === 0) && (
//                     <div className="flex items-start justify-between mb-2">
//                       <h3 className="font-bold text-foreground">{campaign.title}</h3>
//                       {campaign.is_active && <Badge className="bg-success/15 text-success border-success/30">Active</Badge>}
//                     </div>
//                   )}

//                   {campaign.description && (
//                     <p className="text-sm text-muted-foreground mb-3">{campaign.description}</p>
//                   )}

//                   {/* Progress */}
//                   {target > 0 && (
//                     <div className="mb-3">
//                       <div className="flex justify-between text-xs text-muted-foreground mb-1.5">
//                         <span className="font-medium text-success">{fmt(collected)} collected</span>
//                         <span>Goal: {fmt(target)}</span>
//                       </div>
//                       <Progress value={pct} className="h-2" />
//                       <p className="text-xs text-muted-foreground mt-1">{pct}% of goal · {cDonations.length} donors</p>
//                     </div>
//                   )}

//                   <div className="flex items-center gap-2 flex-wrap">
//                     <Button
//                       size="sm" variant="outline"
//                       className="text-xs h-7"
//                       onClick={() => setExpandedCampaignId(isExpanded ? null : campaign.id)}
//                     >
//                       <Users size={12} className="mr-1" />
//                       {cDonations.length} Donors
//                       {isExpanded ? <ChevronUp size={12} className="ml-1" /> : <ChevronDown size={12} className="ml-1" />}
//                     </Button>
//                     {isAdmin && (
//                       <>
//                         <Button
//                           size="sm" className="btn-primary-gradient text-xs h-7"
//                           onClick={() => { setSelectedCampaign(campaign); setShowAddDonation(true); }}
//                         >
//                           <Plus size={12} className="mr-1" /> Add Donation
//                         </Button>
//                         <Button
//                           size="sm" variant="ghost"
//                           className="text-xs h-7 text-destructive hover:bg-destructive/10"
//                           onClick={() => deleteCampaignMutation.mutate(campaign.id)}
//                         >
//                           Delete
//                         </Button>
//                       </>
//                     )}
//                   </div>

//                   {/* Expanded donor list */}
//                   {isExpanded && (
//                     <div className="mt-3 pt-3 border-t border-border space-y-2">
//                       {cDonations.length === 0 ? (
//                         <p className="text-xs text-muted-foreground text-center py-2">No donations yet for this campaign</p>
//                       ) : cDonations.map(d => (
//                         <div key={d.id} className="flex items-center justify-between text-sm">
//                           <div className="flex items-center gap-2">
//                             <div className="w-7 h-7 rounded-full bg-success/15 flex items-center justify-center text-xs font-bold text-success">
//                               {d.is_anonymous ? '?' : d.donor_name.charAt(0).toUpperCase()}
//                             </div>
//                             <div>
//                               <p className="font-medium text-foreground text-xs">{d.is_anonymous ? 'Anonymous' : d.donor_name}</p>
//                               <p className="text-[10px] text-muted-foreground">{d.payment_method} · {format(new Date(d.date), 'dd MMM')}</p>
//                             </div>
//                           </div>
//                           <div className="flex items-center gap-2">
//                             <span className="font-semibold text-success text-xs">{fmt(d.amount)}</span>
//                             {d.proof_url && (
//                               <button onClick={() => openLightbox(d.proof_url!)} className="text-primary hover:text-primary/80">
//                                 <Image size={12} />
//                               </button>
//                             )}
//                           </div>
//                         </div>
//                       ))}
//                     </div>
//                   )}
//                 </div>
//               </div>
//             );
//           })}
//         </div>
//       )}

//       {/* Main Tabs */}
//       <Tabs defaultValue="donations">
//         <TabsList className="w-full sm:w-auto">
//           <TabsTrigger value="donations" className="flex-1 sm:flex-none">
//             Donations <Badge variant="secondary" className="ml-2">{donations.length}</Badge>
//           </TabsTrigger>
//           <TabsTrigger value="expenses" className="flex-1 sm:flex-none">
//             Expenses <Badge variant="secondary" className="ml-2">{expenses.length}</Badge>
//           </TabsTrigger>
//         </TabsList>

//         <TabsContent value="donations" className="mt-4 space-y-3">
//           {loadingDonations ? (
//             Array.from({ length: 4 }).map((_, i) => <div key={i} className="vcp-card h-16 animate-pulse" />)
//           ) : donations.length === 0 ? (
//             <EmptyState icon="💰" message="No donations recorded yet" />
//           ) : donations.map(d => (
//             <div key={d.id} className="vcp-card p-4 flex items-center gap-4">
//               <div className={cn("w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0",
//                 d.payment_method === 'cash' ? 'bg-warning/15' :
//                 d.payment_method === 'upi' ? 'bg-success/15' : 'bg-primary/15'
//               )}>
//                 {d.payment_method === 'cash' ? <Banknote size={18} className="text-warning" /> :
//                  d.payment_method === 'upi' ? <Smartphone size={18} className="text-success" /> :
//                  <QrCode size={18} className="text-primary" />}
//               </div>
//               <div className="flex-1 min-w-0">
//                 <div className="flex items-center gap-2 flex-wrap">
//                   <span className="font-semibold text-foreground text-sm">{d.is_anonymous ? 'Anonymous' : d.donor_name}</span>
//                   <Badge variant="outline" className="text-[10px] px-1.5 capitalize">{d.payment_method}</Badge>
//                 </div>
//                 <p className="text-xs text-muted-foreground mt-0.5">
//                   {format(new Date(d.date), 'dd MMM yyyy')}
//                   {d.notes && ` · ${d.notes}`}
//                 </p>
//               </div>
//               <div className="text-right flex-shrink-0 flex flex-col items-end gap-1">
//                 <p className="font-bold text-success">{fmt(d.amount)}</p>
//                 {d.proof_url && (
//                   <button onClick={() => openLightbox(d.proof_url!)} className="flex items-center gap-0.5 text-[10px] text-primary hover:underline">
//                     <Image size={10} /> Proof
//                   </button>
//                 )}
//               </div>
//             </div>
//           ))}
//         </TabsContent>

//         <TabsContent value="expenses" className="mt-4 space-y-3">
//           {loadingExpenses ? (
//             Array.from({ length: 4 }).map((_, i) => <div key={i} className="vcp-card h-16 animate-pulse" />)
//           ) : expenses.length === 0 ? (
//             <EmptyState icon="🧾" message="No expenses recorded yet" />
//           ) : expenses.map(e => (
//             <div key={e.id} className="vcp-card p-4 flex items-center gap-4">
//               <div className="w-10 h-10 rounded-full bg-destructive/15 flex items-center justify-center flex-shrink-0">
//                 <TrendingDown size={18} className="text-destructive" />
//               </div>
//               <div className="flex-1 min-w-0">
//                 <div className="flex items-center gap-2 flex-wrap">
//                   <span className="font-semibold text-foreground text-sm truncate">{e.description}</span>
//                   <Badge variant="outline" className="text-[10px] px-1.5">{e.category}</Badge>
//                 </div>
//                 <p className="text-xs text-muted-foreground mt-0.5">
//                   {format(new Date(e.date), 'dd MMM yyyy')}
//                   {e.notes && ` · ${e.notes}`}
//                 </p>
//               </div>
//               <div className="text-right flex-shrink-0 flex flex-col items-end gap-1">
//                 <p className="font-bold text-destructive">{fmt(e.amount)}</p>
//                 {e.proof_url && (
//                   <button onClick={() => openLightbox(e.proof_url!)} className="flex items-center gap-0.5 text-[10px] text-primary hover:underline">
//                     <Image size={10} /> Proof
//                   </button>
//                 )}
//               </div>
//             </div>
//           ))}
//         </TabsContent>
//       </Tabs>

//       {/* Dialogs */}
//       <AddDonationDialog
//         open={showAddDonation}
//         onClose={() => { setShowAddDonation(false); setSelectedCampaign(null); }}
//         campaigns={campaigns}
//         selectedCampaign={selectedCampaign}
//         villageId={villageId!}
//         upiId={upiId}
//         qrCodeUrl={qrCodeUrl}
//         onSubmit={(d) => addDonationMutation.mutate(d)}
//         loading={addDonationMutation.isPending}
//         onZoomQr={openLightbox}
//       />

//       <AddExpenseDialog
//         open={showAddExpense}
//         onClose={() => setShowAddExpense(false)}
//         categories={EXPENSE_CATEGORIES}
//         villageId={villageId!}
//         onSubmit={(d) => addExpenseMutation.mutate(d)}
//         loading={addExpenseMutation.isPending}
//       />

//       <CreateCampaignDialog
//         open={showCreateCampaign}
//         onClose={() => setShowCreateCampaign(false)}
//         villageId={villageId!}
//         onSubmit={(d) => createCampaignMutation.mutate(d)}
//         loading={createCampaignMutation.isPending}
//       />

//       {/* Lightbox */}
//       {lightbox && (
//         <ImageLightbox
//           images={lightbox.images}
//           initialIndex={lightbox.index}
//           onClose={() => setLightbox(null)}
//         />
//       )}
//     </div>
//   );
// };

// // ─── Sub-components ───────────────────────────────────────────────────────────
// const StatCard = ({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string; color: string }) => (
//   <div className="vcp-card p-4 flex items-center gap-4">
//     <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center",
//       color === 'success' ? 'bg-success/15 text-success' :
//       color === 'destructive' ? 'bg-destructive/15 text-destructive' : 'bg-primary/15 text-primary'
//     )}>
//       {icon}
//     </div>
//     <div>
//       <p className="text-xs text-muted-foreground">{label}</p>
//       <p className="font-bold text-lg text-foreground">{value}</p>
//     </div>
//   </div>
// );

// const EmptyState = ({ icon, message }: { icon: string; message: string }) => (
//   <div className="vcp-card p-10 text-center">
//     <p className="text-4xl mb-3">{icon}</p>
//     <p className="text-muted-foreground">{message}</p>
//   </div>
// );

// // ─── Image Lightbox ───────────────────────────────────────────────────────────
// const ImageLightbox: React.FC<{ images: string[]; initialIndex: number; onClose: () => void }> = ({ images, initialIndex, onClose }) => {
//   const [idx, setIdx] = useState(initialIndex);
//   const prev = useCallback(() => setIdx(i => (i - 1 + images.length) % images.length), [images.length]);
//   const next = useCallback(() => setIdx(i => (i + 1) % images.length), [images.length]);

//   React.useEffect(() => {
//     const handler = (e: KeyboardEvent) => {
//       if (e.key === 'Escape') onClose();
//       if (e.key === 'ArrowLeft') prev();
//       if (e.key === 'ArrowRight') next();
//     };
//     window.addEventListener('keydown', handler);
//     return () => window.removeEventListener('keydown', handler);
//   }, [onClose, prev, next]);

//   return (
//     <div className="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-center" onClick={onClose}>
//       <button className="absolute top-16 right-4 sm:top-4 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors z-10" onClick={onClose}>
//         <X size={18} />
//       </button>
//       {images.length > 1 && (
//         <div className="absolute top-4 left-1/2 -translate-x-1/2 text-white/70 text-sm z-10">{idx + 1} / {images.length}</div>
//       )}
//       <div className="relative w-full max-w-3xl max-h-[80vh] flex items-center justify-center px-16" onClick={e => e.stopPropagation()}>
//         <img src={images[idx]} alt="" className="max-w-full max-h-[80vh] object-contain rounded-xl shadow-2xl" />
//         {images.length > 1 && (
//           <>
//             <button onClick={prev} className="absolute left-2 w-10 h-10 rounded-full bg-white/10 hover:bg-white/25 flex items-center justify-center text-white transition-colors">
//               <ChevronLeft size={20} />
//             </button>
//             <button onClick={next} className="absolute right-2 w-10 h-10 rounded-full bg-white/10 hover:bg-white/25 flex items-center justify-center text-white transition-colors">
//               <ChevronRight size={20} />
//             </button>
//           </>
//         )}
//       </div>
//       {images.length > 1 && (
//         <div className="flex gap-2 mt-4 px-4 overflow-x-auto max-w-full" onClick={e => e.stopPropagation()}>
//           {images.map((url, i) => (
//             <button key={i} onClick={() => setIdx(i)} className={cn("flex-shrink-0 w-14 h-14 rounded-lg overflow-hidden border-2 transition-all", i === idx ? "border-primary scale-110" : "border-white/20 hover:border-white/50 opacity-60 hover:opacity-100")}>
//               <img src={url} alt="" className="w-full h-full object-cover" />
//             </button>
//           ))}
//         </div>
//       )}
//     </div>
//   );
// };

// // ─── Add Donation Dialog ──────────────────────────────────────────────────────
// const AddDonationDialog: React.FC<{
//   open: boolean; onClose: () => void;
//   campaigns: Campaign[]; selectedCampaign: Campaign | null;
//   villageId: string; upiId: string | null; qrCodeUrl: string | null;
//   onSubmit: (d: Record<string, unknown>) => void; loading: boolean;
//   onZoomQr?: (url: string) => void;
// }> = ({ open, onClose, campaigns, selectedCampaign, villageId, upiId, qrCodeUrl, onSubmit, loading, onZoomQr }) => {
//   const getInitialForm = (campaign: Campaign | null) => ({
//     donor_name: '', amount: '', date: format(new Date(), 'yyyy-MM-dd'),
//     payment_method: 'cash', campaign_id: campaign?.id ?? '',
//     notes: '', is_anonymous: false, proof_url: '',
//   });
//   const [form, setForm] = useState(() => getInitialForm(selectedCampaign));
//   const [uploading, setUploading] = useState(false);
//   const fileRef = useRef<HTMLInputElement>(null);
//   const set = (k: string, v: unknown) => setForm(p => ({ ...p, [k]: v }));

//   // Reset form whenever dialog opens/closes or selectedCampaign changes
//   React.useEffect(() => {
//     if (open) setForm(getInitialForm(selectedCampaign));
//   }, [open, selectedCampaign?.id]);

//   const handleProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
//     const file = e.target.files?.[0];
//     if (!file) return;
//     setUploading(true);
//     try {
//       const compressed = await compressImage(file, 'proof');
//       const ext = 'jpg';
//       const path = `proofs/${villageId}/${Date.now()}.${ext}`;
//       const { error } = await supabase.storage.from('donation-proofs').upload(path, compressed, { upsert: true });
//       if (error) throw error;
//       const { data: urlData } = supabase.storage.from('donation-proofs').getPublicUrl(path);
//       set('proof_url', urlData.publicUrl);
//       toast.success('Proof uploaded ✓');
//     } catch (err: any) {
//       toast.error('Upload failed: ' + err.message);
//     } finally {
//       setUploading(false);
//     }
//   };

//   const selectedMethod = PAYMENT_METHODS.find(m => m.value === form.payment_method);

//   return (
//     <Dialog open={open} onOpenChange={onClose}>
//       <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
//         <DialogHeader>
//           <DialogTitle className="flex items-center gap-2">
//             <DollarSign size={18} className="text-success" /> Record Donation
//           </DialogTitle>
//         </DialogHeader>

//         <div className="space-y-4">
//           {/* Payment method selector */}
//           <div>
//             <Label className="text-sm font-medium">Payment Method *</Label>
//             <div className="grid grid-cols-3 gap-2 mt-1.5">
//               {PAYMENT_METHODS.map(m => (
//                 <button
//                   key={m.value}
//                   type="button"
//                   onClick={() => set('payment_method', m.value)}
//                   className={cn(
//                     'flex flex-col items-center gap-1.5 p-3 rounded-xl border text-xs font-medium transition-all',
//                     form.payment_method === m.value
//                       ? 'border-primary bg-primary/10 text-primary'
//                       : 'border-border text-muted-foreground hover:border-primary/40'
//                   )}
//                 >
//                   {m.icon}
//                   {m.label}
//                 </button>
//               ))}
//             </div>
//           </div>

//           {/* UPI / QR info when selected */}
//           {(form.payment_method === 'upi' || form.payment_method === 'scanner') && (upiId || qrCodeUrl) && (
//             <div className="bg-success/10 border border-success/20 rounded-xl p-3 flex gap-3 items-start">
//               {qrCodeUrl && (
//                 <button
//                   type="button"
//                   onClick={() => onZoomQr?.(qrCodeUrl)}
//                   className="group relative flex-shrink-0"
//                   title="Tap to enlarge"
//                 >
//                   <img src={qrCodeUrl} alt="QR" className="w-20 h-20 rounded-lg object-contain border border-border group-hover:opacity-90 transition-opacity" />
//                   <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
//                     <ZoomIn size={16} className="text-primary" />
//                   </div>
//                 </button>
//               )}
//               <div>
//                 {upiId && (
//                   <>
//                     <p className="text-xs text-muted-foreground">UPI ID</p>
//                     <p className="font-mono font-semibold text-foreground text-sm">{upiId}</p>
//                   </>
//                 )}
//                 <p className="text-xs text-muted-foreground mt-1.5">
//                   {qrCodeUrl ? 'Tap QR to enlarge · Pay, then upload screenshot below' : 'Pay, then upload screenshot below'}
//                 </p>
//               </div>
//             </div>
//           )}

//           {/* Donor name */}
//           <div>
//             <Label className="text-sm font-medium">Donor Name *</Label>
//             <Input value={form.donor_name} onChange={e => set('donor_name', e.target.value)} placeholder="Full name" className="mt-1.5" disabled={form.is_anonymous} />
//           </div>
//           <div className="flex items-center gap-2">
//             <input
//               type="checkbox" id="anon"
//               checked={form.is_anonymous}
//               onChange={e => { set('is_anonymous', e.target.checked); if (e.target.checked) set('donor_name', 'Anonymous'); }}
//               className="rounded"
//             />
//             <Label htmlFor="anon" className="cursor-pointer text-sm">Mark as anonymous</Label>
//           </div>

//           {/* Amount */}
//           <div>
//             <Label className="text-sm font-medium">Amount (₹) *</Label>
//             <Input type="number" value={form.amount} onChange={e => set('amount', e.target.value)} placeholder="0.00" className="mt-1.5" />
//           </div>

//           {/* Date */}
//           <div>
//             <Label className="text-sm font-medium">Date *</Label>
//             <Input type="date" value={form.date} onChange={e => set('date', e.target.value)} className="mt-1.5" />
//           </div>

//           {/* Campaign link */}
//           {campaigns.length > 0 && (
//             <div>
//               <Label className="text-sm font-medium">Campaign</Label>
//               <Select value={form.campaign_id || 'none'} onValueChange={v => set('campaign_id', v === 'none' ? '' : v)}>
//                 <SelectTrigger className="mt-1.5"><SelectValue placeholder="General donation" /></SelectTrigger>
//                 <SelectContent>
//                   <SelectItem value="none">General donation</SelectItem>
//                   {campaigns.map(c => <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>)}
//                 </SelectContent>
//               </Select>
//             </div>
//           )}

//           {/* Proof upload */}
//           <div>
//             <Label className="text-sm font-medium">
//               Payment Screenshot
//               {(form.payment_method === 'upi' || form.payment_method === 'scanner') && <span className="text-destructive ml-1">*</span>}
//               <span className="ml-1 text-xs font-normal text-muted-foreground">(for UPI/Cash receipts)</span>
//             </Label>
//             <div className="mt-1.5 flex items-center gap-3">
//               <button
//                 type="button"
//                 onClick={() => fileRef.current?.click()}
//                 className={cn(
//                   "flex items-center gap-2 px-3 py-2 border rounded-xl text-sm transition-colors",
//                   form.proof_url
//                     ? "border-success/30 bg-success/10 text-success"
//                     : "border-border text-muted-foreground hover:bg-muted"
//                 )}
//               >
//                 {uploading
//                   ? <><Loader2 size={14} className="animate-spin" /> Uploading...</>
//                   : form.proof_url
//                     ? <><CheckCircle size={14} /> Uploaded ✓</>
//                     : <><Upload size={14} /> Upload screenshot</>
//                 }
//               </button>
//               <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleProofUpload} />
//             </div>
//           </div>

//           {/* Notes */}
//           <div>
//             <Label className="text-sm font-medium">Notes</Label>
//             <Textarea value={form.notes} onChange={e => set('notes', e.target.value)} placeholder="Optional notes..." className="mt-1.5" rows={2} />
//           </div>
//         </div>

//         <DialogFooter>
//           <Button variant="outline" onClick={onClose}>Cancel</Button>
//           <Button
//             className="btn-primary-gradient"
//             disabled={loading || uploading || !form.donor_name || !form.amount}
//             onClick={() => onSubmit({
//               donor_name: form.donor_name,
//               amount: parseFloat(form.amount),
//               date: form.date,
//               payment_method: form.payment_method,
//               proof_url: form.proof_url || null,
//               campaign_id: form.campaign_id || null,
//               notes: form.notes || null,
//               is_anonymous: form.is_anonymous,
//             })}
//           >
//             {loading ? <><Loader2 size={14} className="animate-spin mr-1.5" />Saving...</> : 'Record Donation'}
//           </Button>
//         </DialogFooter>
//       </DialogContent>
//     </Dialog>
//   );
// };

// // ─── Add Expense Dialog ────────────────────────────────────────────────────────
// const AddExpenseDialog: React.FC<{
//   open: boolean; onClose: () => void;
//   categories: string[]; villageId: string;
//   onSubmit: (d: Record<string, unknown>) => void; loading: boolean;
// }> = ({ open, onClose, categories, villageId, onSubmit, loading }) => {
//   const [form, setForm] = useState({
//     description: '', amount: '', date: format(new Date(), 'yyyy-MM-dd'),
//     category: 'General', notes: '', proof_url: '',
//   });
//   const [uploading, setUploading] = useState(false);
//   const set = (k: string, v: unknown) => setForm(p => ({ ...p, [k]: v }));

//   // Reset on open
//   React.useEffect(() => {
//     if (open) setForm({ description: '', amount: '', date: format(new Date(), 'yyyy-MM-dd'), category: 'General', notes: '', proof_url: '' });
//   }, [open]);

//   const handleProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
//     const file = e.target.files?.[0];
//     if (!file) return;
//     setUploading(true);
//     const compressed = await compressImage(file, 'proof');
//     const path = `expenses/${villageId}/${Date.now()}.jpg`;
//     const { error } = await supabase.storage.from('donation-proofs').upload(path, compressed, { upsert: true });
//     if (error) { toast.error('Upload failed: ' + error.message); setUploading(false); return; }
//     const { data: urlData } = supabase.storage.from('donation-proofs').getPublicUrl(path);
//     set('proof_url', urlData.publicUrl);
//     setUploading(false);
//     toast.success('Proof uploaded');
//   };

//   return (
//     <Dialog open={open} onOpenChange={onClose}>
//       <DialogContent className="max-w-md">
//         <DialogHeader><DialogTitle>Add Expense</DialogTitle></DialogHeader>
//         <div className="space-y-4">
//           <div>
//             <Label>Description *</Label>
//             <Input value={form.description} onChange={e => set('description', e.target.value)} placeholder="What was the expense for?" className="mt-1.5" />
//           </div>
//           <div className="grid grid-cols-2 gap-3">
//             <div>
//               <Label>Amount (₹) *</Label>
//               <Input type="number" value={form.amount} onChange={e => set('amount', e.target.value)} placeholder="0.00" className="mt-1.5" />
//             </div>
//             <div>
//               <Label>Date *</Label>
//               <Input type="date" value={form.date} onChange={e => set('date', e.target.value)} className="mt-1.5" />
//             </div>
//           </div>
//           <div>
//             <Label>Category *</Label>
//             <Select value={form.category} onValueChange={v => set('category', v)}>
//               <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
//               <SelectContent>{categories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
//             </Select>
//           </div>
//           <div>
//             <Label>Proof / Receipt</Label>
//             <div className="mt-1.5 flex items-center gap-2">
//               <label className={cn(
//                 "cursor-pointer flex items-center gap-2 px-3 py-2 border rounded-xl text-sm transition-colors",
//                 form.proof_url ? "border-success/30 bg-success/10 text-success" : "border-border hover:bg-muted"
//               )}>
//                 {uploading ? <><Loader2 size={14} className="animate-spin" /> Uploading...</> :
//                  form.proof_url ? <><CheckCircle size={14} /> Uploaded ✓</> :
//                  <><Image size={14} /> Upload proof</>}
//                 <input type="file" accept="image/*,.pdf" className="hidden" onChange={handleProofUpload} />
//               </label>
//             </div>
//           </div>
//           <div>
//             <Label>Notes</Label>
//             <Textarea value={form.notes} onChange={e => set('notes', e.target.value)} placeholder="Optional notes" className="mt-1.5" rows={2} />
//           </div>
//         </div>
//         <DialogFooter>
//           <Button variant="outline" onClick={onClose}>Cancel</Button>
//           <Button
//             className="btn-primary-gradient"
//             disabled={loading || uploading || !form.description || !form.amount}
//             onClick={() => onSubmit({ description: form.description, amount: parseFloat(form.amount), date: form.date, category: form.category, notes: form.notes || null, proof_url: form.proof_url || null })}
//           >
//             {loading ? 'Saving...' : 'Add Expense'}
//           </Button>
//         </DialogFooter>
//       </DialogContent>
//     </Dialog>
//   );
// };

// // ─── Create Campaign Dialog ───────────────────────────────────────────────────
// const CreateCampaignDialog: React.FC<{
//   open: boolean; onClose: () => void; villageId: string;
//   onSubmit: (d: Record<string, unknown>) => void; loading: boolean;
// }> = ({ open, onClose, villageId, onSubmit, loading }) => {
//   const [form, setForm] = useState({ title: '', description: '', target_amount: '', image_urls: [] as string[] });
//   const [uploading, setUploading] = useState(false);
//   const fileRef = useRef<HTMLInputElement>(null);
//   const set = (k: string, v: unknown) => setForm(p => ({ ...p, [k]: v }));

//   // Reset form whenever dialog opens
//   React.useEffect(() => {
//     if (open) setForm({ title: '', description: '', target_amount: '', image_urls: [] });
//   }, [open]);

//   const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
//     const files = Array.from(e.target.files ?? []).slice(0, 3);
//     if (!files.length) return;
//     setUploading(true);
//     try {
//       const urls: string[] = [];
//       for (const file of files) {
//         const compressed = await compressImage(file, 'post');
//         const path = `campaigns/${villageId}/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
//         const { error } = await supabase.storage.from('post-media').upload(path, compressed, { upsert: false });
//         if (error) throw error;
//         const { data: urlData } = supabase.storage.from('post-media').getPublicUrl(path);
//         urls.push(urlData.publicUrl);
//       }
//       set('image_urls', [...form.image_urls, ...urls].slice(0, 3));
//       toast.success(`${urls.length} image(s) uploaded`);
//     } catch (err: any) {
//       toast.error('Upload failed: ' + err.message);
//     } finally {
//       setUploading(false);
//     }
//   };

//   return (
//     <Dialog open={open} onOpenChange={onClose}>
//       <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
//         <DialogHeader>
//           <DialogTitle className="flex items-center gap-2"><Target size={18} className="text-primary" /> Create Campaign</DialogTitle>
//         </DialogHeader>
//         <div className="space-y-4">
//           <div>
//             <Label>Campaign Title *</Label>
//             <Input value={form.title} onChange={e => set('title', e.target.value)} placeholder="e.g., Temple Renovation Fund" className="mt-1.5" />
//           </div>
//           <div>
//             <Label>Description</Label>
//             <Textarea value={form.description} onChange={e => set('description', e.target.value)} placeholder="Why are you raising funds? What will it be used for?" className="mt-1.5" rows={3} />
//           </div>
//           <div>
//             <Label>Target Amount (₹)</Label>
//             <Input type="number" value={form.target_amount} onChange={e => set('target_amount', e.target.value)} placeholder="Leave blank for no target" className="mt-1.5" />
//           </div>
//           <div>
//             <Label>Campaign Images <span className="text-xs font-normal text-muted-foreground">(up to 3)</span></Label>
//             <div className="mt-1.5">
//               {form.image_urls.length > 0 && (
//                 <div className="grid grid-cols-3 gap-2 mb-2">
//                   {form.image_urls.map((url, i) => (
//                     <div key={i} className="relative group rounded-xl overflow-hidden aspect-video">
//                       <img src={url} alt="" className="w-full h-full object-cover" />
//                       <button
//                         onClick={() => set('image_urls', form.image_urls.filter((_, idx) => idx !== i))}
//                         className="absolute top-1 right-1 w-5 h-5 bg-black/60 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
//                       >
//                         <X size={10} className="text-white" />
//                       </button>
//                     </div>
//                   ))}
//                 </div>
//               )}
//               {form.image_urls.length < 3 && (
//                 <button
//                   type="button"
//                   onClick={() => fileRef.current?.click()}
//                   className="flex items-center gap-2 px-3 py-2 border border-dashed border-border rounded-xl text-sm text-muted-foreground hover:bg-muted transition-colors w-full justify-center"
//                 >
//                   {uploading ? <><Loader2 size={14} className="animate-spin" /> Uploading...</> : <><Camera size={14} /> Add images</>}
//                 </button>
//               )}
//               <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={handleImageUpload} />
//             </div>
//           </div>
//         </div>
//         <DialogFooter>
//           <Button variant="outline" onClick={onClose}>Cancel</Button>
//           <Button
//             className="btn-primary-gradient"
//             disabled={loading || uploading || !form.title}
//             onClick={() => onSubmit({
//               title: form.title,
//               description: form.description || null,
//               target_amount: form.target_amount ? parseFloat(form.target_amount) : null,
//               image_urls: form.image_urls.length > 0 ? form.image_urls : null,
//             })}
//           >
//             {loading ? <><Loader2 size={14} className="animate-spin mr-1.5" />Creating...</> : 'Create Campaign'}
//           </Button>
//         </DialogFooter>
//       </DialogContent>
//     </Dialog>
//   );
// };

// export default DonationsPage;

import React, { useState, useRef, useCallback, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plus, TrendingDown, TrendingUp,
  Lock, Unlock, QrCode, Smartphone, Banknote, Camera,
  Target, Users, X, Loader2, CheckCircle,
  Upload, ZoomIn,
  Search, Download, Edit, Trash2, Eye,
  User, Shield, AlertTriangle,
  Clock, ArrowLeft, LayoutGrid,
  PieChart, Wallet, IndianRupee, Building2, Award, FileText
} from 'lucide-react';
import { supabase } from '@/services/supabaseService';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { downloadBlob } from '@/lib/download';
import { format, parseISO, startOfMonth, endOfMonth, isWithinInterval } from 'date-fns';
import { cn } from '@/lib/utils';
import { compressImage } from '@/lib/imageCompression';
import { useOverlayBackNavigation } from '@/hooks/useOverlayBackNavigation';
import { uploadFile } from '@/services/storageService';
import { formatIndiaDate, formatIndiaDateTime, getIndiaTodayDateInputValue } from '@/lib/dateTime';
import MediaLightbox, { MediaItem } from '@/components/MediaLightbox';
import { FinancialAuditExportModal } from '@/components/FinancialAuditExportModal';

// ─── Bilingual labels (Telugu + English) ─────────────────────────────────────
const LABELS = {
  te: {
    pageTitle:      'విరాళాల నిర్వహణ',
    pageSubtitle:   'చందా ఆధారిత నిధుల ట్రాకింగ్',
    campaigns:      'చందాలు',
    newCampaign:    'కొత్త చందా',
    addDonation:    'విరాళం జోడించు',
    addExpense:     'ఖర్చు జోడించు',
    collected:      'సేకరించినది',
    spent:          'ఖర్చు చేసినది',
    balance:        'నిల్వ',
    donors:         'దాతలు',
    viewDetails:    'వివరాలు చూడు',
    donations:      'విరాళాలు',
    expenses:       'ఖర్చులు',
    summary:        'సారాంశం',
    topDonors:      'అగ్ర దాతలు',
    recentActivity: 'తాజా కార్యకలాపాలు',
    enable:         'డొనేషన్ సిస్టమ్ ఆన్ చేయి',
    disable:        'ఆపివేయి',
    permissions:    'అనుమతులు',
    cancel:         'రద్దు',
    delete:         'తొలగించు',
    edit:           'సవరించు',
    back:           'వెనుకకు',
    donorName:      'దాత పేరు',
    amount:         'మొత్తం (₹)',
    date:           'తేదీ',
    paymentMethod:  'చెల్లింపు పద్ధతి',
    notes:          'గమనికలు',
    proof:          'రుజువు',
    anonymous:      'అజ్ఞాత',
    category:       'వర్గం',
    description:    'వివరణ',
    goalProgress:   'లక్ష్య పురోగతి',
    campaignTitle:  'చందా పేరు లేదా చందా దేనికొరకు',
    targetAmount:   'లక్ష్య మొత్తం',
    campaignImages: 'చందా చిత్రాలు',
    noData:         'డేటా లేదు',
    permMgr:        'అనుమతుల నిర్వహణ',
    canEdit:        'సవరించగలరు',
    canDelete:      'తొలగించగలరు',
    done:           'పూర్తయింది',
    noCampaigns:    'చందాలు ఇంకా మొదలు కాలేదు',
    noCampaignsDesc:'మొదటి చందా మొదలు పెట్టండి',
    noAdmins:       'అడ్మిన్‌లు కనుగొనబడలేదు',
    createFirst:    'మొదటి చందా మొదలు పెట్టండి',
    campaignDetails:'చందా వివరాలు',
    noDonations:    'విరాళాలు లేవు',
    noDonationsDesc:'మీ ఫిల్టర్‌లకు సరిపోయే విరాళాలు లేవు.',
    noExpenses:     'ఖర్చులు లేవు',
    noExpensesDesc: 'ఈ చందాకు ఖర్చులు కనుగొనబడలేదు.',
    allDates:       'అన్ని తేదీలు',
    thisMonth:      'ఈ నెల',
    last3:          'చివరి 3 నెలలు',
    allAmounts:     'అన్ని మొత్తాలు',
    systemOn:       'సిస్టమ్ ఆన్ అయింది',
    systemOff:      'సిస్టమ్ ఆపివేయబడింది',
    donationAdded:  'విరాళం నమోదు అయింది! 🙏',
    donationUpdated:'విరాళం అప్‌డేట్ అయింది',
    donationDeleted:'విరాళం తొలగించబడింది',
    expenseAdded:   'ఖర్చు జోడించబడింది',
    expenseUpdated: 'ఖర్చు అప్‌డేట్ అయింది',
    expenseDeleted: 'ఖర్చు తొలగించబడింది',
    campaignCreated:'చందా మొదలు పెట్టబడింది! 🎯',
    campaignUpdated:'చందా అప్‌డేట్ అయింది',
    campaignDeleted:'చందా తొలగించబడింది',
    permUpdated:    'అనుమతి అప్‌డేట్ అయింది',
    saving:         'సేవ్ అవుతోంది...',
    uploading:      'అప్‌లోడ్ అవుతోంది...',
    uploaded:       'అప్‌లోడ్ అయింది ✓',
    uploadProof:    'రుజువు అప్‌లోడ్ చేయి',
    uploadReceipt:  'రశీదు అప్‌లోడ్ చేయి',
    uploadImages:   'చిత్రాలు జోడించు',
    viewProof:      'రుజువు చూడు',
    update:         'అప్‌డేట్ చేయి',
    addDonationTitle:  'విరాళం నమోదు చేయి',
    editDonationTitle: 'విరాళం సవరించు',
    addExpenseTitle:   'ఖర్చు జోడించు',
    editExpenseTitle:  'ఖర్చు సవరించు',
    createCampaignTitle: 'కొత్త చందా మొదలు పెట్టండి',
    editCampaignTitle:   'చందా సవరించు',
    markAnon:       'అజ్ఞాతంగా మార్కు చేయి',
    overdraft:      'నిల్వ మించింది',
    maxImages:      '(గరిష్టంగా 3)',
    selectCampaign: 'చందా ఎంచుకోండి',
    whatFor:        'దేనికోసం ఖర్చు?',
    optionalNotes:  'ఐచ్ఛిక గమనికలు...',
    leaveBlank:     'లక్ష్యం లేకపోతే ఖాళీగా వదలండి',
    expenseByCategory: 'వర్గం వారీగా ఖర్చు',
    campaignStats:  'చందా వివరాలు',
    totalDonors:    'మొత్తం దాతలు',
    avgDonation:    'సగటు విరాళం',
    balanceStatus:  'నిల్వ స్థితి',
    noExpCat:       'ఖర్చులు లేవు',
    systemDisabled: 'డొనేషన్ సిస్టమ్ నిలిపివేయబడింది',
    systemDisabledDesc: 'విరాళాలు మరియు నిధుల ట్రాకింగ్ సిస్టమ్‌ను ఈ గ్రామం కోసం ఆన్ చేయండి.',
    systemInactive: 'డొనేషన్ సిస్టమ్ సక్రియంగా లేదు',
    systemInactiveDesc: 'గ్రామ అడ్మిన్ ఇంకా డొనేషన్ సిస్టమ్ ఆన్ చేయలేదు.',
    deleteConfirm:  'మీరు ఖచ్చితంగా తొలగించాలనుకుంటున్నారా? ఈ చర్య రద్దు చేయడం సాధ్యం కాదు.',
    deleteCampaignDesc: 'తొలగిస్తే అనుబంధ విరాళాలు మరియు ఖర్చులు కూడా తొలగించబడతాయి. ఈ చర్య రద్దు చేయడం సాధ్యం కాదు.',
    deleteCampaign: 'చందా తొలగించు',
    deleteDonation: 'విరాళం తొలగించు',
    deleteExpense:  'ఖర్చు తొలగించు',
  },
  en: {
    pageTitle:      'Donation Management',
    pageSubtitle:   'Campaign-based fund tracking',
    campaigns:      'Campaigns',
    newCampaign:    'New Campaign',
    addDonation:    'Add Donation',
    addExpense:     'Add Expense',
    collected:      'Collected',
    spent:          'Spent',
    balance:        'Balance',
    donors:         'Donors',
    viewDetails:    'View Details',
    donations:      'Donations',
    expenses:       'Expenses',
    summary:        'Summary',
    topDonors:      'Top Donors',
    recentActivity: 'Recent Activity',
    enable:         'Enable Donations',
    disable:        'Disable',
    permissions:    'Permissions',
    cancel:         'Cancel',
    delete:         'Delete',
    edit:           'Edit',
    back:           'Back',
    donorName:      'Donor Name',
    amount:         'Amount (₹)',
    date:           'Date',
    paymentMethod:  'Payment Method',
    notes:          'Notes',
    proof:          'Proof',
    anonymous:      'Anonymous',
    category:       'Category',
    description:    'Description',
    goalProgress:   'of goal',
    campaignTitle:  'Campaign Title',
    targetAmount:   'Target Amount',
    campaignImages: 'Campaign Images',
    noData:         'No data',
    permMgr:        'Permission Manager',
    canEdit:        'Can Edit',
    canDelete:      'Can Delete',
    done:           'Done',
    noCampaigns:    'No campaigns yet',
    noCampaignsDesc:'Create your first campaign to start tracking.',
    noAdmins:       'No admins found.',
    createFirst:    'Create First Campaign',
    campaignDetails:'Campaign Details',
    noDonations:    'No donations',
    noDonationsDesc:'No donations match your filters.',
    noExpenses:     'No expenses',
    noExpensesDesc: 'No expenses found for this campaign.',
    allDates:       'All Dates',
    thisMonth:      'This Month',
    last3:          'Last 3 Months',
    allAmounts:     'All Amounts',
    systemOn:       'Donations enabled',
    systemOff:      'Donations disabled',
    donationAdded:  'Donation recorded! 🙏',
    donationUpdated:'Donation updated',
    donationDeleted:'Donation deleted',
    expenseAdded:   'Expense added',
    expenseUpdated: 'Expense updated',
    expenseDeleted: 'Expense deleted',
    campaignCreated:'Campaign created! 🎯',
    campaignUpdated:'Campaign updated',
    campaignDeleted:'Campaign deleted',
    permUpdated:    'Permission updated',
    saving:         'Saving...',
    uploading:      'Uploading...',
    uploaded:       'Uploaded ✓',
    uploadProof:    'Upload proof',
    uploadReceipt:  'Upload receipt',
    uploadImages:   'Add images',
    viewProof:      'View proof',
    update:         'Update',
    addDonationTitle:  'Record Donation',
    editDonationTitle: 'Edit Donation',
    addExpenseTitle:   'Add Expense',
    editExpenseTitle:  'Edit Expense',
    createCampaignTitle: 'Create New Campaign',
    editCampaignTitle:   'Edit Campaign',
    markAnon:       'Mark as anonymous',
    overdraft:      'Exceeds balance',
    maxImages:      '(max 3)',
    selectCampaign: 'Select campaign',
    whatFor:        'What was this for?',
    optionalNotes:  'Optional notes...',
    leaveBlank:     'Leave blank for no target',
    expenseByCategory: 'Expenses by Category',
    campaignStats:  'Campaign Stats',
    totalDonors:    'Total Donors',
    avgDonation:    'Avg Donation',
    balanceStatus:  'Balance',
    noExpCat:       'No expenses',
    systemDisabled: 'Donations Disabled',
    systemDisabledDesc: 'Enable the donation system for this village.',
    systemInactive: 'Donations Not Active',
    systemInactiveDesc: 'The village admin has not enabled donations yet.',
    deleteConfirm:  'Are you sure? This action cannot be undone.',
    deleteCampaignDesc: 'This will also delete all associated donations and expenses. This cannot be undone.',
    deleteCampaign: 'Delete Campaign',
    deleteDonation: 'Delete Donation',
    deleteExpense:  'Delete Expense',
  },
};

// Language context – single atom of state lifted to module level via React context
const LangCtx = React.createContext<{ lang: 'te' | 'en'; toggle: () => void }>({ lang: 'te', toggle: () => {} });
const useLang = () => { const ctx = React.useContext(LangCtx); return { T: LABELS[ctx.lang], lang: ctx.lang, toggle: ctx.toggle }; };

// Language toggle button – reusable
const LangToggle: React.FC = () => {
  const { lang, toggle } = React.useContext(LangCtx);
  return (
    <button onClick={toggle}
      className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border text-xs font-medium hover:bg-muted transition-colors">
      <span className={lang === 'te' ? 'text-foreground' : 'text-muted-foreground'}>తె</span>
      <span className="text-muted-foreground">/</span>
      <span className={lang === 'en' ? 'text-foreground' : 'text-muted-foreground'}>EN</span>
    </button>
  );
};

// ─── Formatters ───────────────────────────────────────────────────────────────
const fmt = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
const fmtShort = (n: number) =>
  n >= 100000 ? `₹${(n / 100000).toFixed(1)}L` : n >= 1000 ? `₹${(n / 1000).toFixed(1)}K` : `₹${n}`;
const fmtDate = (d: string) => formatIndiaDate(d, d);

// ─── Types ────────────────────────────────────────────────────────────────────
type Campaign = {
  id: string; title: string; description: string | null;
  target_amount: number | null; is_active: boolean;
  image_urls: string[] | null; created_at: string; village_id: string;
};
type Donation = {
  id: string; donor_name: string; amount: number; date: string;
  payment_method: string; proof_url: string | null; is_anonymous: boolean;
  campaign_id: string | null; notes: string | null; village_id: string; added_by: string;
};
type Expense = {
  id: string; description: string; amount: number; date: string;
  category: string; proof_url: string | null; notes: string | null;
  campaign_id: string | null; village_id: string; responsible_admin: string;
};
type AdminPermissions = { user_id?: string; can_edit_campaign: boolean; can_delete_campaign: boolean; };
type CampaignStats = { totalDonations: number; totalExpenses: number; balance: number; donorCount: number; };
type DateFilter   = 'all' | 'this_month' | 'last_3_months';
type AmountFilter = 'all' | 'under_1k' | '1k_10k' | 'above_10k';
type View         = 'dashboard' | 'campaign_detail';
type PdfLangMode  = 'te' | 'en' | 'both';

// ─── Constants ────────────────────────────────────────────────────────────────
const PAYMENT_METHODS = [
  { value: 'cash',    label: 'Cash',       icon: Banknote },
  { value: 'upi',     label: 'UPI',        icon: Smartphone },
  { value: 'scanner', label: 'QR స్కాన్',  icon: QrCode },
];
const EXPENSE_CATEGORIES = [
  'General','Construction','Materials','Labour','Transport',
  'Food & Refreshments','Religious','Medical','Education','Other',
];
const COLORS = [
  { bg: 'from-amber-500 to-orange-600'  },
  { bg: 'from-emerald-500 to-teal-600'  },
  { bg: 'from-blue-500 to-indigo-600'   },
  { bg: 'from-purple-500 to-violet-600' },
  { bg: 'from-rose-500 to-pink-600'     },
];
const col = (i: number) => COLORS[i % COLORS.length];

// ─── Service ──────────────────────────────────────────────────────────────────
const svc = {
  stats: (donations: Donation[], expenses: Expense[], cid: string): CampaignStats => {
    const d = donations.filter(x => x.campaign_id === cid);
    const e = expenses.filter(x  => x.campaign_id === cid);
    const td = d.reduce((s, x) => s + Number(x.amount), 0);
    const te = e.reduce((s, x) => s + Number(x.amount), 0);
    return { totalDonations: td, totalExpenses: te, balance: td - te,
      donorCount: new Set(d.filter(x => !x.is_anonymous).map(x => x.donor_name)).size + d.filter(x => x.is_anonymous).length };
  },
  filterDate: <T extends { date: string }>(items: T[], f: DateFilter): T[] => {
    if (f === 'all') return items;
    const now = new Date();
    if (f === 'this_month') return items.filter(i => isWithinInterval(parseISO(i.date), { start: startOfMonth(now), end: endOfMonth(now) }));
    const start = new Date(now.getFullYear(), now.getMonth() - 3, 1);
    return items.filter(i => parseISO(i.date) >= start);
  },
  filterAmt: <T extends { amount: number }>(items: T[], f: AmountFilter): T[] => {
    if (f === 'all')       return items;
    if (f === 'under_1k')  return items.filter(i => Number(i.amount) < 1000);
    if (f === '1k_10k')    return items.filter(i => Number(i.amount) >= 1000 && Number(i.amount) <= 10000);
    return items.filter(i => Number(i.amount) > 10000);
  },
  topDonors: (donations: Donation[], limit = 5) => {
    const map = new Map<string, number>();
    donations.forEach(d => { const k = d.is_anonymous ? 'అజ్ఞాత' : d.donor_name; map.set(k, (map.get(k) ?? 0) + Number(d.amount)); });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([name, amount]) => ({ name, amount }));
  },
  csv: async (data: Record<string, unknown>[], name: string) => {
    if (!data.length) { toast.error('Export కోసం డేటా లేదు'); return; }
    const h = Object.keys(data[0]);
    const csv = [h.join(','), ...data.map(r => h.map(k => JSON.stringify(r[k] ?? '')).join(','))].join('\n');
    await downloadBlob(new Blob([csv], { type: 'text/csv' }), `${name}.csv`);
    toast.success('CSV ఎక్స్‌పోర్ట్ అయింది!');
  },
};

// ─── Micro Components ─────────────────────────────────────────────────────────
const esc = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const reportLabel = (mode: PdfLangMode, key: keyof typeof LABELS.en) => {
  if (mode === 'te') return LABELS.te[key];
  if (mode === 'en') return LABELS.en[key];
  return `${LABELS.te[key]} / ${LABELS.en[key]}`;
};

const reportText = (mode: PdfLangMode, te: string, en: string) => {
  if (mode === 'te') return te;
  if (mode === 'en') return en;
  return `${te} / ${en}`;
};

const loadExternalScript = (src: string) => new Promise<void>((resolve, reject) => {
  const existing = document.querySelector(`script[src="${src}"]`) as HTMLScriptElement | null;
  if (existing?.dataset.loaded === 'true') {
    resolve();
    return;
  }

  const script = existing ?? document.createElement('script');
  if (!existing) {
    script.src = src;
    script.async = true;
    document.head.appendChild(script);
  }

  script.onload = () => {
    script.dataset.loaded = 'true';
    resolve();
  };
  script.onerror = () => reject(new Error(`Failed to load script: ${src}`));
});

const openDonationPdfReport = async ({
  mode,
  villageName,
  campaign,
  donations,
  expenses,
  stats,
}: {
  mode: PdfLangMode;
  villageName: string;
  campaign: Campaign;
  donations: Donation[];
  expenses: Expense[];
  stats: CampaignStats;
}) => {
  const topDonors = svc.topDonors(donations, 8);
  const expenseByCategory = Object.entries(
    expenses.reduce((acc, expense) => {
      acc[expense.category] = (acc[expense.category] ?? 0) + Number(expense.amount);
      return acc;
    }, {} as Record<string, number>),
  ).sort((a, b) => b[1] - a[1]);
  const averageDonation = donations.length ? stats.totalDonations / donations.length : 0;
  const progress = campaign.target_amount ? ((stats.totalDonations / campaign.target_amount) * 100) : null;
  const generatedAt = formatIndiaDateTime(new Date());
  const loadingToast = toast.loading('Preparing PDF...');

  const html = `<!DOCTYPE html>
  <html lang="${mode === 'te' ? 'te' : 'en'}">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <title>${esc(campaign.title)} - ${esc(reportText(mode, 'విరాళాల నివేదిక', 'Donation Report'))}</title>
      <style>
        :root {
          --ink: #14213d;
          --muted: #52607a;
          --line: #d8e1ee;
          --panel: #f5f8fc;
          --soft: #eef4fb;
          --brand: #0f766e;
          --brand-2: #14532d;
          --danger: #b91c1c;
        }
        * { box-sizing: border-box; }
        body {
          margin: 0;
          background: #eef3f8;
          color: var(--ink);
          font-family: "Noto Sans Telugu", "Nirmala UI", "Segoe UI", sans-serif;
          line-height: 1.45;
          padding: 24px;
        }
        .sheet {
          max-width: 980px;
          margin: 0 auto;
          background: white;
          border-radius: 24px;
          overflow: hidden;
          box-shadow: 0 24px 70px rgba(15, 23, 42, 0.14);
        }
        .hero {
          background: linear-gradient(135deg, #0f766e, #1d4ed8);
          color: white;
          padding: 30px 32px 26px;
        }
        .hero h1 {
          margin: 0;
          font-size: 30px;
          line-height: 1.15;
        }
        .hero p {
          margin: 10px 0 0;
          color: rgba(255,255,255,0.82);
          font-size: 14px;
        }
        .meta {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
          gap: 12px;
          margin-top: 22px;
        }
        .meta-card {
          background: rgba(255,255,255,0.12);
          border: 1px solid rgba(255,255,255,0.16);
          border-radius: 16px;
          padding: 14px 16px;
        }
        .meta-card .label {
          font-size: 11px;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: rgba(255,255,255,0.72);
        }
        .meta-card .value {
          margin-top: 6px;
          font-size: 15px;
          font-weight: 700;
        }
        .content {
          padding: 28px 32px 36px;
        }
        .section {
          margin-top: 26px;
        }
        .section:first-child {
          margin-top: 0;
        }
        .section-title {
          margin: 0 0 14px;
          font-size: 18px;
          font-weight: 800;
        }
        .summary-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
          gap: 12px;
        }
        .summary-card {
          border: 1px solid var(--line);
          background: linear-gradient(180deg, #ffffff, var(--panel));
          border-radius: 18px;
          padding: 16px;
        }
        .summary-card .label {
          color: var(--muted);
          font-size: 12px;
        }
        .summary-card .value {
          margin-top: 6px;
          font-size: 24px;
          font-weight: 800;
        }
        .summary-card .sub {
          margin-top: 4px;
          color: var(--muted);
          font-size: 12px;
        }
        .split {
          display: grid;
          grid-template-columns: 1.2fr 0.8fr;
          gap: 16px;
        }
        .panel {
          border: 1px solid var(--line);
          border-radius: 18px;
          background: var(--soft);
          padding: 18px;
        }
        .chips {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
        }
        .chip {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          border-radius: 999px;
          padding: 8px 12px;
          background: white;
          border: 1px solid var(--line);
          font-size: 12px;
          color: var(--muted);
        }
        table {
          width: 100%;
          border-collapse: collapse;
          border-spacing: 0;
          overflow: hidden;
          border-radius: 18px;
          border: 1px solid var(--line);
        }
        thead th {
          background: #e7eef7;
          color: var(--ink);
          font-size: 12px;
          text-align: left;
          padding: 12px 14px;
        }
        tbody td {
          border-top: 1px solid var(--line);
          padding: 12px 14px;
          font-size: 13px;
          vertical-align: top;
        }
        tbody tr:nth-child(even) td {
          background: #fbfdff;
        }
        .amount-positive {
          color: var(--brand-2);
          font-weight: 700;
        }
        .amount-negative {
          color: var(--danger);
          font-weight: 700;
        }
        .empty {
          padding: 16px;
          border: 1px dashed var(--line);
          border-radius: 18px;
          color: var(--muted);
          text-align: center;
          background: #fbfdff;
        }
        .footer {
          margin-top: 28px;
          padding-top: 14px;
          border-top: 1px solid var(--line);
          color: var(--muted);
          font-size: 12px;
          text-align: center;
        }
        @media print {
          body {
            background: white;
            padding: 0;
          }
          .sheet {
            max-width: none;
            border-radius: 0;
            box-shadow: none;
          }
          .hero, .content {
            break-inside: avoid;
          }
        }
        @media (max-width: 760px) {
          body { padding: 0; }
          .hero, .content { padding: 20px; }
          .split { grid-template-columns: 1fr; }
        }
      </style>
    </head>
    <body>
      <div class="sheet">
        <div class="hero">
          <h1>${esc(reportText(mode, 'విరాళాల నివేదిక', 'Donation Report'))}</h1>
          <p>${esc(reportText(mode, 'గ్రామ విరాళాలు మరియు ఖర్చుల సమగ్ర నివేదిక', 'Well-organized donations and expenses report'))}</p>
          <div class="meta">
            <div class="meta-card">
              <div class="label">${esc(reportText(mode, 'గ్రామం', 'Village'))}</div>
              <div class="value">${esc(villageName)}</div>
            </div>
            <div class="meta-card">
              <div class="label">${esc(reportText(mode, 'చందా', 'Campaign'))}</div>
              <div class="value">${esc(campaign.title)}</div>
            </div>
            <div class="meta-card">
              <div class="label">${esc(reportText(mode, 'రిపోర్ట్ రూపొందించిన సమయం', 'Generated On'))}</div>
              <div class="value">${esc(generatedAt)}</div>
            </div>
          </div>
        </div>
        <div class="content">
          <div class="section">
            <h2 class="section-title">${esc(reportLabel(mode, 'summary'))}</h2>
            <div class="summary-grid">
              <div class="summary-card">
                <div class="label">${esc(reportLabel(mode, 'collected'))}</div>
                <div class="value">${esc(fmt(stats.totalDonations))}</div>
                <div class="sub">${esc(reportLabel(mode, 'donations'))}: ${esc(String(donations.length))}</div>
              </div>
              <div class="summary-card">
                <div class="label">${esc(reportLabel(mode, 'spent'))}</div>
                <div class="value">${esc(fmt(stats.totalExpenses))}</div>
                <div class="sub">${esc(reportLabel(mode, 'expenses'))}: ${esc(String(expenses.length))}</div>
              </div>
              <div class="summary-card">
                <div class="label">${esc(reportLabel(mode, 'balance'))}</div>
                <div class="value">${esc(fmt(stats.balance))}</div>
                <div class="sub">${esc(reportLabel(mode, 'totalDonors'))}: ${esc(String(stats.donorCount))}</div>
              </div>
              <div class="summary-card">
                <div class="label">${esc(reportLabel(mode, 'goalProgress'))}</div>
                <div class="value">${esc(progress === null ? '—' : `${progress.toFixed(1)}%`)}</div>
                <div class="sub">${esc(reportLabel(mode, 'avgDonation'))}: ${esc(donations.length ? fmt(averageDonation) : '—')}</div>
              </div>
            </div>
          </div>

          <div class="section split">
            <div class="panel">
              <h2 class="section-title">${esc(reportLabel(mode, 'topDonors'))}</h2>
              ${topDonors.length
                ? `<div class="chips">${topDonors.map((donor, index) => `
                  <div class="chip">
                    <strong>#${index + 1}</strong>
                    <span>${esc(donor.name)}</span>
                    <strong>${esc(fmt(donor.amount))}</strong>
                  </div>`).join('')}</div>`
                : `<div class="empty">${esc(reportLabel(mode, 'noDonations'))}</div>`}
            </div>
            <div class="panel">
              <h2 class="section-title">${esc(reportLabel(mode, 'expenseByCategory'))}</h2>
              ${expenseByCategory.length
                ? `<div class="chips">${expenseByCategory.map(([category, amount]) => `
                  <div class="chip">
                    <span>${esc(category)}</span>
                    <strong>${esc(fmt(amount))}</strong>
                  </div>`).join('')}</div>`
                : `<div class="empty">${esc(reportLabel(mode, 'noExpenses'))}</div>`}
            </div>
          </div>

          <div class="section">
            <h2 class="section-title">${esc(reportLabel(mode, 'donations'))}</h2>
            ${donations.length ? `
              <table>
                <thead>
                  <tr>
                    <th>${esc(reportLabel(mode, 'date'))}</th>
                    <th>${esc(reportLabel(mode, 'donorName'))}</th>
                    <th>${esc(reportLabel(mode, 'paymentMethod'))}</th>
                    <th>${esc(reportLabel(mode, 'notes'))}</th>
                    <th>${esc(reportLabel(mode, 'amount'))}</th>
                  </tr>
                </thead>
                <tbody>
                  ${donations.map((donation) => `
                    <tr>
                      <td>${esc(fmtDate(donation.date))}</td>
                      <td>${esc(donation.is_anonymous ? reportLabel(mode, 'anonymous') : donation.donor_name)}</td>
                      <td>${esc(donation.payment_method)}</td>
                      <td>${esc(donation.notes || '—')}</td>
                      <td class="amount-positive">${esc(fmt(Number(donation.amount)))}</td>
                    </tr>`).join('')}
                </tbody>
              </table>
            ` : `<div class="empty">${esc(reportLabel(mode, 'noDonationsDesc'))}</div>`}
          </div>

          <div class="section">
            <h2 class="section-title">${esc(reportLabel(mode, 'expenses'))}</h2>
            ${expenses.length ? `
              <table>
                <thead>
                  <tr>
                    <th>${esc(reportLabel(mode, 'date'))}</th>
                    <th>${esc(reportLabel(mode, 'description'))}</th>
                    <th>${esc(reportLabel(mode, 'category'))}</th>
                    <th>${esc(reportLabel(mode, 'notes'))}</th>
                    <th>${esc(reportLabel(mode, 'amount'))}</th>
                  </tr>
                </thead>
                <tbody>
                  ${expenses.map((expense) => `
                    <tr>
                      <td>${esc(fmtDate(expense.date))}</td>
                      <td>${esc(expense.description)}</td>
                      <td>${esc(expense.category)}</td>
                      <td>${esc(expense.notes || '—')}</td>
                      <td class="amount-negative">${esc(fmt(Number(expense.amount)))}</td>
                    </tr>`).join('')}
                </tbody>
              </table>
            ` : `<div class="empty">${esc(reportLabel(mode, 'noExpensesDesc'))}</div>`}
          </div>

          <div class="footer">
            ${esc(reportText(mode, 'బ్రౌజర్ ప్రింట్ డైలాగ్‌లో Save as PDF ఎంచుకుని డౌన్‌లోడ్ చేయండి.', 'Use the browser print dialog and choose Save as PDF to download.'))}
          </div>
        </div>
      </div>
    </body>
  </html>`;

  try {
    await Promise.all([
      loadExternalScript('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js'),
      loadExternalScript('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js'),
    ]);
    const html2canvas = (window as any).html2canvas as ((element: HTMLElement, options?: Record<string, unknown>) => Promise<HTMLCanvasElement>) | undefined;
    const jsPDF = (window as any).jspdf?.jsPDF as (new (...args: any[]) => any) | undefined;
    if (!html2canvas || !jsPDF) {
      throw new Error('PDF libraries did not load');
    }

    const parser = new DOMParser();
    const parsed = parser.parseFromString(html, 'text/html');
    const styleMarkup = parsed.head.innerHTML;
    const bodyMarkup = parsed.body.innerHTML;

    const container = document.createElement('div');
    container.style.position = 'fixed';
    container.style.left = '-10000px';
    container.style.top = '0';
    container.style.width = '794px';
    container.style.zIndex = '-1';
    container.innerHTML = `${styleMarkup}${bodyMarkup}`;
    document.body.appendChild(container);

    const sheet = container.querySelector('.sheet') as HTMLElement | null;
    if (!sheet) {
      throw new Error('Could not prepare the PDF layout');
    }

    const canvas = await html2canvas(sheet, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      windowWidth: 794,
    });

    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imageWidth = pageWidth;
    const imageHeight = (canvas.height * imageWidth) / canvas.width;
    const imageData = canvas.toDataURL('image/png');

    let remainingHeight = imageHeight;
    let position = 0;
    pdf.addImage(imageData, 'PNG', 0, position, imageWidth, imageHeight, undefined, 'FAST');
    remainingHeight -= pageHeight;

    while (remainingHeight > 0) {
      position = remainingHeight - imageHeight;
      pdf.addPage();
      pdf.addImage(imageData, 'PNG', 0, position, imageWidth, imageHeight, undefined, 'FAST');
      remainingHeight -= pageHeight;
    }

    const suffix = mode === 'te' ? 'telugu' : mode === 'en' ? 'english' : 'bilingual';
    const safeName = campaign.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'campaign';
    await downloadBlob(pdf.output('blob'), `${safeName}-${suffix}-report.pdf`);

    document.body.removeChild(container);
    toast.success('PDF downloaded', { id: loadingToast });
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'PDF download failed', { id: loadingToast });
  }
};

const StatCard: React.FC<{ label: string; value: string; sub?: string; icon: React.ReactNode; className?: string }> = ({ label, value, sub, icon, className }) => (
  <div className={cn('rounded-2xl p-4 flex items-start gap-3 border', className)}>
    <div className="p-2.5 rounded-xl bg-white/20 flex-shrink-0">{icon}</div>
    <div className="min-w-0">
      <p className="text-xs font-medium uppercase tracking-wider opacity-75 truncate">{label}</p>
      <p className="text-xl font-bold mt-0.5">{value}</p>
      {sub && <p className="text-xs mt-0.5 opacity-60">{sub}</p>}
    </div>
  </div>
);

const EmptyState: React.FC<{ icon: React.ReactNode; title: string; description: string; action?: React.ReactNode }> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center py-14 text-center">
    <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center mb-4">{icon}</div>
    <h3 className="font-semibold text-foreground mb-1">{title}</h3>
    <p className="text-sm text-muted-foreground max-w-xs">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

const SearchBar: React.FC<{ value: string; onChange: (v: string) => void; placeholder?: string }> = ({ value, onChange, placeholder = 'వెతకండి...' }) => (
  <div className="relative flex-1 min-w-[180px]">
    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
    <Input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} className="pl-9 h-9 text-sm" />
    {value && <button onClick={() => onChange('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X size={13} /></button>}
  </div>
);

// ─── Image Gallery with lightbox ──────────────────────────────────────────────
const ImageGallery: React.FC<{ urls: string[] }> = ({ urls }) => {
  const [lb, setLb] = useState<number | null>(null);
  const items: MediaItem[] = urls.map((url) => ({ url, type: 'image' }));
  if (!urls.length) return null;
  return (
    <>
      <div className="flex gap-2 flex-wrap">
        {urls.map((url, i) => (
          <button key={i} onClick={() => setLb(i)}
            className="relative w-20 h-14 rounded-xl overflow-hidden border border-border bg-muted hover:opacity-90 group flex-shrink-0">
            <img src={url} alt="" className="w-full h-full object-contain" onError={e => { (e.target as HTMLImageElement).src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="80" height="56"><rect width="80" height="56" fill="%23f0f0f0"/><text x="40" y="32" text-anchor="middle" fill="%23999" font-size="10">Image</text></svg>'; }} />
            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 bg-black/30 transition-opacity">
              <ZoomIn size={14} className="text-white" />
            </div>
          </button>
        ))}
      </div>
      {lb !== null && (
        <MediaLightbox items={items} initialIndex={lb} onClose={() => setLb(null)} />
      )}
    </>
  );
};

// ─── QR Zoom ──────────────────────────────────────────────────────────────────
const QRDisplay: React.FC<{ qrCodeUrl: string; upiId: string | null }> = ({ qrCodeUrl, upiId }) => {
  const [zoom, setZoom] = useState(false);
  return (
    <>
      <div className="flex items-start gap-3 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
        <button onClick={() => setZoom(true)} className="relative flex-shrink-0 group w-20 h-20 rounded-xl overflow-hidden border border-emerald-300 bg-white">
          <img src={qrCodeUrl} alt="QR Code" className="w-full h-full object-contain p-1" />
          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 bg-black/20 transition-opacity">
            <ZoomIn size={14} className="text-white" />
          </div>
        </button>
        <div>
          <p className="text-xs font-medium text-emerald-800 mb-1">UPI / QR కోడ్</p>
          {upiId && <><p className="text-xs text-muted-foreground">UPI ID</p><p className="font-mono font-semibold text-sm">{upiId}</p></>}
          <p className="text-xs text-muted-foreground mt-1.5">చెల్లించిన తర్వాత స్క్రీన్‌షాట్ అప్‌లోడ్ చేయండి</p>
        </div>
      </div>
      {zoom && (
        <MediaLightbox items={[{ url: qrCodeUrl, type: 'image' }]} onClose={() => setZoom(false)} />
      )}
    </>
  );
};

const ConfirmDialog: React.FC<{ open: boolean; onClose: () => void; onConfirm: () => void; title: string; description: string; loading?: boolean }> = ({ open, onClose, onConfirm, title, description, loading }) => {
  const { T } = useLang();

  useOverlayBackNavigation(open, onClose, 'confirm-dialog');
  return (
  <Dialog open={open} onOpenChange={onClose}>
    <DialogContent className="max-w-sm">
      <DialogHeader>
        <div className="flex items-center gap-3 mb-1">
          <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0"><AlertTriangle size={20} className="text-red-600" /></div>
          <DialogTitle>{title}</DialogTitle>
        </div>
      </DialogHeader>
      <p className="text-sm text-muted-foreground">{description}</p>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>{T.cancel}</Button>
        <Button variant="destructive" onClick={onConfirm} disabled={loading}>
          {loading ? <Loader2 size={14} className="animate-spin mr-1.5" /> : null}{T.delete}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
  );
};

// ─── Campaign Card ─────────────────────────────────────────────────────────────
const CampaignCard: React.FC<{
  campaign: Campaign; stats: CampaignStats; colorIndex: number;
  canEdit: boolean; canDelete: boolean;
  onClick: () => void; onEdit: () => void; onDelete: () => void;
}> = ({ campaign, stats, colorIndex, canEdit, canDelete, onClick, onEdit, onDelete }) => {
  const { T } = useLang();
  const c = col(colorIndex);
  const progress = campaign.target_amount ? Math.min((stats.totalDonations / campaign.target_amount) * 100, 100) : null;
  return (
    <div className="group rounded-2xl border bg-card overflow-hidden cursor-pointer hover:shadow-lg transition-all duration-200 hover:-translate-y-0.5" onClick={onClick}>
      <div className={cn('h-1.5 bg-gradient-to-r', c.bg)} />
      <div className="p-5">
        <div className="flex items-start justify-between mb-3">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 bg-gradient-to-br', c.bg)}>
              <Building2 size={15} className="text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-foreground text-sm leading-tight truncate">{campaign.title}</h3>
              {campaign.description && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{campaign.description}</p>}
            </div>
          </div>
          <div className="flex items-center gap-1 ml-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity flex-shrink-0">
            {canEdit && (
              <button onClick={e => { e.stopPropagation(); onEdit(); }} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"><Edit size={13} /></button>
            )}
            {canDelete && (
              <button onClick={e => { e.stopPropagation(); onDelete(); }} className="p-1.5 rounded-lg hover:bg-red-50 text-muted-foreground hover:text-red-500 transition-colors"><Trash2 size={13} /></button>
            )}
          </div>
        </div>

        {/* Campaign images preview */}
        {campaign.image_urls && campaign.image_urls.length > 0 && (
          <div className="mb-3" onClick={e => e.stopPropagation()}>
            <ImageGallery urls={campaign.image_urls} />
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 mb-3">
          <div className="text-center"><p className="text-xs text-muted-foreground mb-0.5">{T.collected}</p><p className="font-bold text-sm text-emerald-600">{fmtShort(stats.totalDonations)}</p></div>
          <div className="text-center border-x border-border"><p className="text-xs text-muted-foreground mb-0.5">{T.spent}</p><p className="font-bold text-sm text-red-500">{fmtShort(stats.totalExpenses)}</p></div>
          <div className="text-center"><p className="text-xs text-muted-foreground mb-0.5">{T.balance}</p><p className={cn('font-bold text-sm', stats.balance >= 0 ? 'text-blue-600' : 'text-red-600')}>{fmtShort(Math.abs(stats.balance))}</p></div>
        </div>

        {progress !== null && (
          <div className="mb-3">
            <div className="flex justify-between text-xs text-muted-foreground mb-1"><span>{progress.toFixed(0)}% {T.goalProgress}</span><span>{fmt(campaign.target_amount!)}</span></div>
            <div className="h-2 bg-muted rounded-full overflow-hidden"><div className={cn('h-full rounded-full bg-gradient-to-r transition-all duration-500', c.bg)} style={{ width: `${progress}%` }} /></div>
          </div>
        )}

        <div className="flex items-center justify-between pt-3 border-t border-border">
          <span className="text-xs text-muted-foreground flex items-center gap-1"><Users size={11} />{stats.donorCount} {T.donors}</span>
          <span className="text-xs text-primary font-medium">{T.viewDetails} →</span>
        </div>
      </div>
    </div>
  );
};

// ─── Global Stats Bar ─────────────────────────────────────────────────────────
const GlobalStatsBar: React.FC<{ donations: Donation[]; expenses: Expense[]; campaigns: Campaign[] }> = ({ donations, expenses, campaigns }) => {
  const { T, lang } = useLang();
  const td = donations.reduce((s, d) => s + Number(d.amount), 0);
  const te = expenses.reduce((s, e)  => s + Number(e.amount), 0);
  const bal = td - te;
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <StatCard label={T.collected} value={fmtShort(td)} sub={`${donations.length} ${T.donations}`} icon={<TrendingUp size={18} className="text-white" />} className="bg-gradient-to-br from-emerald-500 to-teal-600 text-white border-0" />
      <StatCard label={T.spent}     value={fmtShort(te)} sub={`${expenses.length} entries`}  icon={<TrendingDown size={18} className="text-white" />} className="bg-gradient-to-br from-rose-500 to-pink-600 text-white border-0" />
      <StatCard label={T.balance}   value={fmtShort(Math.abs(bal))} sub={bal < 0 ? (lang === 'te' ? 'బడ్జెట్ మించింది' : 'Over budget') : (lang === 'te' ? 'అందుబాటులో ఉంది' : 'Available')} icon={<Wallet size={18} className="text-white" />} className={cn('text-white border-0', bal >= 0 ? 'bg-gradient-to-br from-blue-500 to-indigo-600' : 'bg-gradient-to-br from-orange-500 to-red-600')} />
      <StatCard label={T.campaigns} value={String(campaigns.length)} sub={`${campaigns.filter(c => c.is_active).length} active`} icon={<Target size={18} className="text-white" />} className="bg-gradient-to-br from-amber-500 to-orange-600 text-white border-0" />
    </div>
  );
};

// ─── Recent Transactions ──────────────────────────────────────────────────────
const RecentTransactions: React.FC<{ donations: Donation[]; expenses: Expense[]; campaigns: Campaign[] }> = ({ donations, expenses, campaigns }) => {
  const { T } = useLang();
  const cmap = useMemo(() => new Map(campaigns.map(c => [c.id, c.title])), [campaigns]);
  const items = useMemo(() => [
    ...donations.map(d => ({ ...d, _t: 'D' as const })),
    ...expenses.map(e  => ({ ...e, _t: 'E' as const })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 10), [donations, expenses]);

  if (!items.length) return null;
  return (
    <div className="rounded-2xl border bg-card p-5">
      <h3 className="font-semibold text-foreground flex items-center gap-2 mb-4"><Clock size={15} className="text-primary" />{T.recentActivity}</h3>
      <div className="space-y-1.5">
        {items.map(item => {
          const isD = item._t === 'D';
          const name = isD ? (item as Donation).donor_name : (item as Expense).description;
          return (
            <div key={item.id} className="flex items-center gap-3 py-2 border-b border-border/40 last:border-0">
              <div className={cn('w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0', isD ? 'bg-emerald-100 text-emerald-600' : 'bg-red-100 text-red-500')}>
                {isD ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground truncate">{name}</p>
                <p className="text-xs text-muted-foreground">{item.campaign_id ? (cmap.get(item.campaign_id) ?? '—') : 'General'} · {fmtDate(item.date)}</p>
              </div>
              <span className={cn('font-semibold text-sm flex-shrink-0', isD ? 'text-emerald-600' : 'text-red-500')}>
                {isD ? '+' : '-'}{fmt(Number(item.amount))}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ─── Top Donors ───────────────────────────────────────────────────────────────
const TopDonorsList: React.FC<{ donations: Donation[] }> = ({ donations }) => {
  const { T } = useLang();
  const top = useMemo(() => svc.topDonors(donations, 5), [donations]);
  if (!top.length) return null;
  const max = top[0]?.amount ?? 1;
  return (
    <div className="rounded-2xl border bg-card p-5">
      <h3 className="font-semibold text-foreground flex items-center gap-2 mb-4"><Award size={15} className="text-amber-500" />{T.topDonors}</h3>
      <div className="space-y-3">
        {top.map((d, i) => (
          <div key={d.name} className="flex items-center gap-3">
            <div className={cn('w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0', i === 0 ? 'bg-amber-100 text-amber-700' : i === 1 ? 'bg-zinc-100 text-zinc-600' : 'bg-orange-50 text-orange-600')}>{i + 1}</div>
            <div className="flex-1 min-w-0">
              <div className="flex justify-between mb-1"><span className="text-sm font-medium text-foreground truncate">{d.name}</span><span className="text-sm font-bold ml-2">{fmt(d.amount)}</span></div>
              <div className="h-1.5 bg-muted rounded-full overflow-hidden"><div className="h-full bg-gradient-to-r from-amber-400 to-orange-500 rounded-full" style={{ width: `${(d.amount / max) * 100}%` }} /></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ─── Campaign Detail View ──────────────────────────────────────────────────────
const CampaignDetailView: React.FC<{
  campaign: Campaign; donations: Donation[]; expenses: Expense[];
  stats: CampaignStats; colorIndex: number;
  canAddDonation: boolean; canAddExpense: boolean; canEdit: boolean; canDelete: boolean;
  onBack: () => void; onAddDonation: () => void; onAddExpense: () => void;
  onDeleteCampaign: () => void;
  onEditDonation: (d: Donation) => void; onDeleteDonation: (d: Donation) => void;
  onEditExpense: (e: Expense) => void; onDeleteExpense: (e: Expense) => void;
  onExport: (t: 'donations' | 'expenses') => void;
  onExportPdf: (mode: PdfLangMode) => void;
}> = ({ campaign, donations, expenses, stats, colorIndex, canAddDonation, canAddExpense, canEdit, canDelete, onBack, onAddDonation, onAddExpense, onDeleteCampaign, onEditDonation, onDeleteDonation, onEditExpense, onDeleteExpense, onExport, onExportPdf }) => {
  const { T, lang } = useLang();
  const [search, setSearch]             = useState('');
  const [dateF,  setDateF]              = useState<DateFilter>('all');
  const [amtF,   setAmtF]               = useState<AmountFilter>('all');
  const [tab,    setTab]                = useState('donations');
  const [proofZoomUrl, setProofZoomUrl] = useState<string | null>(null);
  const c = col(colorIndex);
  const progress = campaign.target_amount ? Math.min((stats.totalDonations / campaign.target_amount) * 100, 100) : null;

  const fd = useMemo(() => {
    let d = donations;
    if (search) d = d.filter(i => i.donor_name.toLowerCase().includes(search.toLowerCase()) || (i.notes ?? '').toLowerCase().includes(search.toLowerCase()));
    return svc.filterAmt(svc.filterDate(d, dateF), amtF);
  }, [donations, search, dateF, amtF]);

  const fe = useMemo(() => {
    let e = expenses;
    if (search) e = e.filter(i => i.description.toLowerCase().includes(search.toLowerCase()) || (i.notes ?? '').toLowerCase().includes(search.toLowerCase()));
    return svc.filterAmt(svc.filterDate(e, dateF), amtF);
  }, [expenses, search, dateF, amtF]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button onClick={onBack} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl hover:bg-muted transition-colors text-sm text-muted-foreground hover:text-foreground font-medium shrink-0">
            <ArrowLeft size={15} /> <span className="inline">{T.back}</span>
          </button>
          <div className="flex-1 min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-foreground truncate">{campaign.title}</h2>
            <p className="text-xs text-muted-foreground">{T.campaignStats}</p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
          {canAddDonation && (
            <Button size="sm" onClick={onAddDonation} className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white text-xs whitespace-nowrap">
              <Plus size={13} className="mr-1 shrink-0" />{T.addDonation}
            </Button>
          )}
          {canAddExpense && (
            <Button size="sm" variant="outline" onClick={onAddExpense} className="w-full sm:w-auto border-red-200 text-red-600 hover:bg-red-50 text-xs whitespace-nowrap">
              <Plus size={13} className="mr-1 shrink-0" />{T.addExpense}
            </Button>
          )}
          {canDelete && (
            <Button size="sm" variant="destructive" onClick={onDeleteCampaign} className="w-full sm:w-auto text-xs whitespace-nowrap col-span-2 sm:col-span-1">
              <Trash2 size={13} className="mr-1 shrink-0" />{T.deleteCampaign}
            </Button>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card/80 p-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-foreground">PDF Export</p>
            <p className="text-xs text-muted-foreground">Download the report in Telugu, English, or bilingual format.</p>
          </div>
          <div className="grid grid-cols-3 gap-2 w-full sm:w-auto">
            <Button variant="outline" size="sm" onClick={() => onExportPdf('te')} className="w-full text-xs px-2 whitespace-nowrap">
              <Download size={13} className="mr-1 shrink-0" />PDF Telugu
            </Button>
            <Button variant="outline" size="sm" onClick={() => onExportPdf('en')} className="w-full text-xs px-2 whitespace-nowrap">
              <Download size={13} className="mr-1 shrink-0" />PDF English
            </Button>
            <Button size="sm" onClick={() => onExportPdf('both')} className="w-full btn-primary-gradient text-xs px-2 whitespace-nowrap">
              <Download size={13} className="mr-1 shrink-0" />PDF Both
            </Button>
          </div>
        </div>
      </div>

      {/* Summary banner */}
      <div className={cn('rounded-2xl p-5 bg-gradient-to-br text-white', c.bg)}>
        {campaign.description && <p className="text-sm opacity-80 mb-4">{campaign.description}</p>}
        {/* Campaign images in detail view – clickable to open */}
        {campaign.image_urls && campaign.image_urls.length > 0 && (
          <div className="mb-4">
            <ImageGallery urls={campaign.image_urls} />
          </div>
        )}
        <div className="grid grid-cols-3 gap-4">
          <div><p className="text-xs opacity-70 uppercase tracking-wider">{T.collected}</p><p className="text-xl font-bold mt-0.5">{fmt(stats.totalDonations)}</p></div>
          <div><p className="text-xs opacity-70 uppercase tracking-wider">{T.spent}</p><p className="text-xl font-bold mt-0.5">{fmt(stats.totalExpenses)}</p></div>
          <div><p className="text-xs opacity-70 uppercase tracking-wider">{T.balance}</p><p className="text-xl font-bold mt-0.5">{fmt(stats.balance)}</p></div>
        </div>
        {progress !== null && (
          <div className="mt-4">
            <div className="flex justify-between text-xs opacity-70 mb-1.5"><span>{progress.toFixed(0)}% of ₹{campaign.target_amount?.toLocaleString('en-IN')} goal</span></div>
            <div className="h-2 bg-white/20 rounded-full"><div className="h-full bg-white rounded-full transition-all" style={{ width: `${progress}%` }} /></div>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
        <SearchBar value={search} onChange={setSearch} placeholder={lang === "te" ? "లావాదేవీలు వెతకండి..." : "Search transactions..."} />
        <Select value={dateF} onValueChange={v => setDateF(v as DateFilter)}>
          <SelectTrigger className="w-full h-9 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{T.allDates}</SelectItem>
            <SelectItem value="this_month">{T.thisMonth}</SelectItem>
            <SelectItem value="last_3_months">{T.last3}</SelectItem>
          </SelectContent>
        </Select>
        <Select value={amtF} onValueChange={v => setAmtF(v as AmountFilter)}>
          <SelectTrigger className="w-full h-9 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{T.allAmounts}</SelectItem>
            <SelectItem value="under_1k">₹1K {lang === "te" ? "కంటే తక్కువ" : "and below"}</SelectItem>
            <SelectItem value="1k_10k">₹1K – ₹10K</SelectItem>
            <SelectItem value="above_10k">₹10K {lang === "te" ? "కంటే ఎక్కువ" : "and above"}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Tabs */}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="donations">{T.donations} ({fd.length})</TabsTrigger>
          <TabsTrigger value="expenses">{T.expenses} ({fe.length})</TabsTrigger>
          <TabsTrigger value="summary">{T.summary}</TabsTrigger>
        </TabsList>

        {/* Donations */}
        <TabsContent value="donations" className="mt-4 space-y-2">
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={() => onExport('donations')}><Download size={13} className="mr-1.5" />Export CSV</Button>
          </div>
          {fd.length === 0
            ? <EmptyState icon={<IndianRupee size={24} className="text-muted-foreground" />} title={T.noDonations} description={T.noDonationsDesc} />
            : fd.map(d => (
              <div key={d.id} className="flex items-center gap-3 p-3.5 rounded-xl border bg-card hover:bg-muted/30 transition-colors">
                <div className="w-9 h-9 rounded-full bg-emerald-100 flex items-center justify-center flex-shrink-0"><User size={15} className="text-emerald-600" /></div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm">{d.donor_name}</p>
                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                    <span className="text-xs text-muted-foreground">{fmtDate(d.date)}</span>
                    <Badge variant="outline" className="text-xs py-0 h-4">{d.payment_method}</Badge>
                    {d.is_anonymous && <Badge variant="secondary" className="text-xs py-0 h-4">{T.anonymous}</Badge>}
                  </div>
                  {d.notes && <p className="text-xs text-muted-foreground mt-0.5 truncate">{d.notes}</p>}
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <div className="text-right">
                    <p className="font-bold text-emerald-600 text-sm">{fmt(Number(d.amount))}</p>
                    {d.proof_url && <button type="button" onClick={() => setProofZoomUrl(d.proof_url)} className="text-xs text-primary flex items-center gap-0.5 mt-0.5"><Eye size={10} />{T.proof}</button>}
                  </div>
                  {canEdit && <button onClick={() => onEditDonation(d)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"><Edit size={13} /></button>}
                  {canDelete && <button onClick={() => onDeleteDonation(d)} className="p-1.5 rounded-lg hover:bg-red-50 text-muted-foreground hover:text-red-500"><Trash2 size={13} /></button>}
                </div>
              </div>
            ))}
        </TabsContent>

        {/* Expenses */}
        <TabsContent value="expenses" className="mt-4 space-y-2">
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={() => onExport('expenses')}><Download size={13} className="mr-1.5" />Export CSV</Button>
          </div>
          {fe.length === 0
            ? <EmptyState icon={<TrendingDown size={24} className="text-muted-foreground" />} title={T.noExpenses} description={T.noExpensesDesc} />
            : fe.map(e => (
              <div key={e.id} className="flex items-center gap-3 p-3.5 rounded-xl border bg-card hover:bg-muted/30 transition-colors">
                <div className="w-9 h-9 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0"><TrendingDown size={15} className="text-red-500" /></div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm">{e.description}</p>
                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                    <span className="text-xs text-muted-foreground">{fmtDate(e.date)}</span>
                    <Badge variant="outline" className="text-xs py-0 h-4">{e.category}</Badge>
                  </div>
                  {e.notes && <p className="text-xs text-muted-foreground mt-0.5 truncate">{e.notes}</p>}
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <div className="text-right">
                    <p className="font-bold text-red-500 text-sm">-{fmt(Number(e.amount))}</p>
                    {e.proof_url && <button type="button" onClick={() => setProofZoomUrl(e.proof_url)} className="text-xs text-primary flex items-center gap-0.5 mt-0.5"><Eye size={10} />రుజువు</button>}
                  </div>
                  {canEdit && <button onClick={() => onEditExpense(e)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"><Edit size={13} /></button>}
                  {canDelete && <button onClick={() => onDeleteExpense(e)} className="p-1.5 rounded-lg hover:bg-red-50 text-muted-foreground hover:text-red-500"><Trash2 size={13} /></button>}
                </div>
              </div>
            ))}
        </TabsContent>

        {/* Summary */}
        <TabsContent value="summary" className="mt-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl border bg-card p-4">
              <h4 className="text-sm font-semibold mb-3 flex items-center gap-2"><PieChart size={14} />{T.expenseByCategory}</h4>
              {Object.entries(expenses.reduce((acc, e) => { acc[e.category] = (acc[e.category] ?? 0) + Number(e.amount); return acc; }, {} as Record<string, number>)).sort((a, b) => b[1] - a[1]).map(([cat, amt]) => (
                <div key={cat} className="flex justify-between items-center py-1.5 border-b border-border/50 last:border-0 text-sm">
                  <span className="text-muted-foreground">{cat}</span><span className="font-medium">{fmt(amt)}</span>
                </div>
              ))}
              {!expenses.length && <p className="text-xs text-muted-foreground text-center py-3">{T.noExpCat}</p>}
            </div>
            <div className="rounded-xl border bg-card p-4 space-y-3">
              <h4 className="text-sm font-semibold flex items-center gap-2"><Award size={14} className="text-amber-500" />{T.campaignStats}</h4>
              <div><p className="text-xs text-muted-foreground">{T.totalDonors}</p><p className="font-bold">{stats.donorCount}</p></div>
              <div><p className="text-xs text-muted-foreground">{T.avgDonation}</p><p className="font-bold">{donations.length ? fmt(stats.totalDonations / donations.length) : '—'}</p></div>
              <div><p className="text-xs text-muted-foreground">{T.balanceStatus}</p><p className={cn('font-bold text-lg', stats.balance >= 0 ? 'text-emerald-600' : 'text-red-500')}>{fmt(stats.balance)}</p></div>
              {campaign.target_amount && <div><p className="text-xs text-muted-foreground">{T.goalProgress}</p><p className="font-bold">{((stats.totalDonations / campaign.target_amount) * 100).toFixed(1)}%</p></div>}
            </div>
          </div>
        </TabsContent>
      </Tabs>
      {proofZoomUrl && (
        <MediaLightbox items={[{ url: proofZoomUrl, type: 'image' }]} onClose={() => setProofZoomUrl(null)} />
      )}
    </div>
  );
};

// ─── Permission Manager ────────────────────────────────────────────────────────
const PermissionManagerDialog: React.FC<{ open: boolean; onClose: () => void; villageId: string }> = ({ open, onClose, villageId }) => {
  const qc = useQueryClient();
  const { T } = useLang();
  const [saving, setSaving] = useState<string | null>(null);

  useOverlayBackNavigation(open, onClose, 'permission-manager-dialog');

  // Step 1: get all user_ids with role='admin' in this village
  const { data: adminRoles = [] } = useQuery<{ user_id: string }[]>({
    queryKey: ['v-admin-roles', villageId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('user_roles')
        .select('user_id')
        .eq('village_id', villageId)
        .eq('role', 'admin');
      if (error) throw error;
      return data ?? [];
    },
    enabled: open && !!villageId,
  });

  // Step 2: get profile names for those user_ids
  const adminUserIds = adminRoles.map(r => r.user_id);
  const { data: profiles = [] } = useQuery<{ user_id: string; full_name: string }[]>({
    queryKey: ['v-admin-profiles', villageId, adminUserIds.join(',')],
    queryFn: async () => {
      if (!adminUserIds.length) return [];
      const { data, error } = await supabase
        .from('profiles')
        .select('user_id, full_name')
        .in('user_id', adminUserIds);
      if (error) throw error;
      return data ?? [];
    },
    enabled: open && adminUserIds.length > 0,
  });

  // Merge: list of { user_id, full_name }
  const profileMap = useMemo(() => new Map(profiles.map(p => [p.user_id, p.full_name])), [profiles]);
  const admins = useMemo(() => adminRoles.map(r => ({
    user_id:   r.user_id,
    full_name: profileMap.get(r.user_id) ?? 'Admin',
  })), [adminRoles, profileMap]);

  const { data: perms = [] } = useQuery<AdminPermissions[]>({
    queryKey: ['all-perms', villageId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('admin_permissions')
        .select('*')
        .eq('village_id', villageId);
      if (error) throw error;
      return data ?? [];
    },
    enabled: open && !!villageId,
  });

  const pmap = useMemo(() => new Map(perms.map(p => [p.user_id, p])), [perms]);

  const toggle = async (uid: string, key: 'can_edit_campaign' | 'can_delete_campaign', val: boolean) => {
    setSaving(`${uid}-${key}`);
    const cur = pmap.get(uid) ?? { can_edit_campaign: false, can_delete_campaign: false };
    const { error } = await supabase
      .from('admin_permissions')
      .upsert({ user_id: uid, village_id: villageId, ...cur, [key]: val },
               { onConflict: 'user_id,village_id' });
    if (error) {
      toast.error('Update failed: ' + error.message);
    } else {
      qc.invalidateQueries({ queryKey: ['all-perms', villageId] });
      qc.invalidateQueries({ queryKey: ['aperms'] });
      toast.success(T.permUpdated);
    }
    setSaving(null);
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Shield size={18} className="text-primary" />
            {T.permMgr}
          </DialogTitle>
        </DialogHeader>

        {/* Explanation */}
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-800 space-y-1">
          <p className="font-semibold">How permissions work:</p>
          <p>• <strong>Can Edit</strong> — Admin can edit campaigns, donations & expenses</p>
          <p>• <strong>Can Delete</strong> — Admin can delete campaigns, donations & expenses</p>
          <p>• Some admin permissions may be managed by protected system settings</p>
        </div>

        <div className="space-y-2 max-h-72 overflow-y-auto">
          {admins.length === 0 ? (
            <div className="text-center py-8">
              <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mx-auto mb-3">
                <Users size={20} className="text-muted-foreground" />
              </div>
              <p className="text-sm font-medium text-foreground mb-1">{T.noAdmins}</p>
              <p className="text-xs text-muted-foreground">
                Assign admin role to users from the Members section first.
              </p>
            </div>
          ) : admins.map((a) => {
            const p = pmap.get(a.user_id) ?? { can_edit_campaign: false, can_delete_campaign: false };
            const editKey   = `${a.user_id}-can_edit_campaign`;
            const deleteKey = `${a.user_id}-can_delete_campaign`;
            return (
              <div key={a.user_id} className="flex items-center justify-between p-3 rounded-xl border bg-card hover:bg-muted/20 transition-colors">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <User size={14} className="text-primary" />
                  </div>
                  <div>
                    <p className="font-medium text-sm">{a.full_name}</p>
                    <p className="text-xs text-muted-foreground">Admin</p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  {/* Can Edit toggle */}
                  <label className="flex flex-col items-center gap-1 cursor-pointer">
                    <span className="text-xs text-muted-foreground">{T.canEdit}</span>
                    <div
                      onClick={() => !saving && toggle(a.user_id, 'can_edit_campaign', !p.can_edit_campaign)}
                      className={cn(
                        'relative w-10 h-5 rounded-full transition-colors cursor-pointer',
                        saving === editKey ? 'opacity-50 cursor-wait' : '',
                        p.can_edit_campaign ? 'bg-emerald-500' : 'bg-muted-foreground/30'
                      )}>
                      <div className={cn(
                        'absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform',
                        p.can_edit_campaign ? 'translate-x-5' : 'translate-x-0.5'
                      )} />
                      {saving === editKey && (
                        <Loader2 size={10} className="absolute inset-0 m-auto animate-spin text-white" />
                      )}
                    </div>
                  </label>
                  {/* Can Delete toggle */}
                  <label className="flex flex-col items-center gap-1 cursor-pointer">
                    <span className="text-xs text-muted-foreground">{T.canDelete}</span>
                    <div
                      onClick={() => !saving && toggle(a.user_id, 'can_delete_campaign', !p.can_delete_campaign)}
                      className={cn(
                        'relative w-10 h-5 rounded-full transition-colors cursor-pointer',
                        saving === deleteKey ? 'opacity-50 cursor-wait' : '',
                        p.can_delete_campaign ? 'bg-red-500' : 'bg-muted-foreground/30'
                      )}>
                      <div className={cn(
                        'absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform',
                        p.can_delete_campaign ? 'translate-x-5' : 'translate-x-0.5'
                      )} />
                      {saving === deleteKey && (
                        <Loader2 size={10} className="absolute inset-0 m-auto animate-spin text-white" />
                      )}
                    </div>
                  </label>
                </div>
              </div>
            );
          })}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{T.done}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

// ─── Donation Dialog (Add + Edit) ─────────────────────────────────────────────
const DonationDialog: React.FC<{
  open: boolean; onClose: () => void;
  campaigns: Campaign[]; defaultCampaignId?: string;
  upiId: string | null; qrCodeUrl: string | null; villageId: string;
  editData?: Donation | null;
  onSubmit: (d: Record<string, unknown>) => void; loading: boolean;
}> = ({ open, onClose, campaigns, defaultCampaignId, upiId, qrCodeUrl, villageId, editData, onSubmit, loading }) => {
  const { T } = useLang();
  const isEdit = !!editData;
  const blank = { donor_name: '', amount: '', date: getIndiaTodayDateInputValue(), payment_method: 'cash', proof_url: '', notes: '', is_anonymous: false, campaign_id: defaultCampaignId ?? campaigns[0]?.id ?? '' };
  const [form, setForm] = useState(blank);
  const [uploading, setUploading] = useState(false);
  const [proofZoomUrl, setProofZoomUrl] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (k: string, v: unknown) => setForm(p => ({ ...p, [k]: v }));

  useOverlayBackNavigation(open, onClose, 'donation-dialog');

  React.useEffect(() => {
    if (!open) return;
    if (editData) setForm({ donor_name: editData.donor_name, amount: String(editData.amount), date: editData.date, payment_method: editData.payment_method, proof_url: editData.proof_url ?? '', notes: editData.notes ?? '', is_anonymous: editData.is_anonymous, campaign_id: editData.campaign_id ?? defaultCampaignId ?? campaigns[0]?.id ?? '' });
    else setForm({ ...blank, campaign_id: defaultCampaignId ?? campaigns[0]?.id ?? '' });
  }, [open, editData]);

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return; setUploading(true);
    try { const compressed = await compressImage(file, 'proof'); const publicUrl = await uploadFile(compressed); set('proof_url', publicUrl); toast.success('రుజువు అప్‌లోడ్ అయింది'); }
    catch (err: any) { toast.error('Upload failed: ' + err.message); } finally { setUploading(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><IndianRupee size={18} className="text-emerald-600" />{isEdit ? T.editDonationTitle : T.addDonationTitle}</DialogTitle></DialogHeader>
        <div className="space-y-4 pb-2">
          <div>
            <Label className="text-sm font-medium">{T.campaigns} *</Label>
            <Select value={form.campaign_id} onValueChange={v => set('campaign_id', v)}>
              <SelectTrigger className="mt-1.5"><SelectValue placeholder={T.selectCampaign} /></SelectTrigger>
              <SelectContent>{campaigns.map(c => <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-sm font-medium">{T.paymentMethod}</Label>
            <div className="grid grid-cols-3 gap-2 mt-1.5">
              {PAYMENT_METHODS.map(m => { const Icon = m.icon; return (
                <button key={m.value} type="button" onClick={() => set('payment_method', m.value)}
                  className={cn('flex flex-col items-center gap-1.5 p-3 rounded-xl border text-xs font-medium transition-all', form.payment_method === m.value ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:border-primary/40')}>
                  <Icon size={16} />{m.label}
                </button>
              ); })}
            </div>
          </div>
          {(form.payment_method === 'upi' || form.payment_method === 'scanner') && qrCodeUrl && (
            <QRDisplay qrCodeUrl={qrCodeUrl} upiId={upiId} />
          )}
          {(form.payment_method === 'upi' || form.payment_method === 'scanner') && !qrCodeUrl && upiId && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3"><p className="text-xs text-muted-foreground">UPI ID</p><p className="font-mono font-semibold text-sm">{upiId}</p></div>
          )}
          <div>
            <Label className="text-sm font-medium">{T.donorName} *</Label>
            <Input value={form.donor_name} onChange={e => set('donor_name', e.target.value)} placeholder="పూర్తి పేరు" className="mt-1.5" disabled={form.is_anonymous} />
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" className="rounded" checked={form.is_anonymous} onChange={e => { set('is_anonymous', e.target.checked); if (e.target.checked) set('donor_name', 'Anonymous'); }} />
            <span className="text-sm text-muted-foreground">{T.markAnon}</span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div><Label className="text-sm font-medium">{T.amount} *</Label><Input type="number" value={form.amount} onChange={e => set('amount', e.target.value)} placeholder="0" className="mt-1.5" /></div>
            <div><Label className="text-sm font-medium">{T.date} *</Label><Input type="date" value={form.date} onChange={e => set('date', e.target.value)} className="mt-1.5" /></div>
          </div>
          <div>
            <Label className="text-sm font-medium">{T.proof}</Label>
            <button type="button" onClick={() => fileRef.current?.click()}
              className={cn('mt-1.5 w-full flex items-center justify-center gap-2 px-3 py-2.5 border-2 border-dashed rounded-xl text-sm transition-colors', form.proof_url ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-border text-muted-foreground hover:bg-muted')}>
              {uploading ? <><Loader2 size={14} className="animate-spin" />{T.uploading}</> : form.proof_url ? <><CheckCircle size={14} />{T.uploaded}</> : <><Upload size={14} />{T.uploadProof}</>}
            </button>
            {form.proof_url && <button type="button" onClick={() => setProofZoomUrl(form.proof_url)} className="text-xs text-primary flex items-center gap-1 mt-1"><Eye size={11} />{T.viewProof}</button>}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={upload} />
          </div>
          <div><Label className="text-sm font-medium">{T.notes}</Label><Textarea value={form.notes} onChange={e => set('notes', e.target.value)} placeholder={T.optionalNotes} className="mt-1.5" rows={2} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{T.cancel}</Button>
          <Button className="bg-emerald-600 hover:bg-emerald-700 text-white" disabled={loading || uploading || !form.donor_name || !form.amount || !form.campaign_id}
            onClick={() => onSubmit({ donor_name: form.donor_name, amount: parseFloat(form.amount), date: form.date, payment_method: form.payment_method, proof_url: form.proof_url || null, campaign_id: form.campaign_id, notes: form.notes || null, is_anonymous: form.is_anonymous })}>
            {loading ? <><Loader2 size={14} className="animate-spin mr-1.5" />{T.saving}</> : isEdit ? T.update : T.addDonationTitle}
          </Button>
        </DialogFooter>
      </DialogContent>
      {proofZoomUrl && (
        <MediaLightbox items={[{ url: proofZoomUrl, type: 'image' }]} onClose={() => setProofZoomUrl(null)} />
      )}
    </Dialog>
  );
};

// ─── Expense Dialog (Add + Edit) ──────────────────────────────────────────────
const ExpenseDialog: React.FC<{
  open: boolean; onClose: () => void;
  campaigns: Campaign[]; defaultCampaignId?: string;
  villageId: string; currentBalance: number;
  editData?: Expense | null;
  onSubmit: (d: Record<string, unknown>) => void; loading: boolean;
}> = ({ open, onClose, campaigns, defaultCampaignId, villageId, currentBalance, editData, onSubmit, loading }) => {
  const { T } = useLang();
  const isEdit = !!editData;
  const blank = { description: '', amount: '', date: getIndiaTodayDateInputValue(), category: 'General', notes: '', proof_url: '', campaign_id: defaultCampaignId ?? campaigns[0]?.id ?? '' };
  const [form, setForm] = useState(blank);
  const [uploading, setUploading] = useState(false);
  const [proofZoomUrl, setProofZoomUrl] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (k: string, v: string) => setForm(p => ({ ...p, [k]: v }));

  useOverlayBackNavigation(open, onClose, 'expense-dialog');

  React.useEffect(() => {
    if (!open) return;
    if (editData) setForm({ description: editData.description, amount: String(editData.amount), date: editData.date, category: editData.category, notes: editData.notes ?? '', proof_url: editData.proof_url ?? '', campaign_id: editData.campaign_id ?? defaultCampaignId ?? campaigns[0]?.id ?? '' });
    else setForm({ ...blank, campaign_id: defaultCampaignId ?? campaigns[0]?.id ?? '' });
  }, [open, editData]);

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return; setUploading(true);
    try {
      const isPdf = file.type === 'application/pdf';
      const uploadedFile = isPdf ? file : await compressImage(file, 'proof');
      const publicUrl = await uploadFile(uploadedFile);
      set('proof_url', publicUrl);
      toast.success('రుజువు అప్‌లోడ్ అయింది');
    }
    catch (err: any) { toast.error('Upload failed: ' + err.message); } finally { setUploading(false); }
  };

  const entered = parseFloat(form.amount) || 0;
  const willOver = entered > currentBalance;

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><TrendingDown size={18} className="text-red-500" />{isEdit ? T.editExpenseTitle : T.addExpenseTitle}</DialogTitle></DialogHeader>
        <div className="space-y-4 pb-2">
          <div>
            <Label className="text-sm font-medium">{T.campaigns} *</Label>
            <Select value={form.campaign_id} onValueChange={v => set('campaign_id', v)}>
              <SelectTrigger className="mt-1.5"><SelectValue placeholder={T.selectCampaign} /></SelectTrigger>
              <SelectContent>{campaigns.map(c => <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label className="text-sm font-medium">{T.description} *</Label><Input value={form.description} onChange={e => set('description', e.target.value)} placeholder={T.whatFor} className="mt-1.5" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-sm font-medium">{T.amount} *</Label>
              <Input type="number" value={form.amount} onChange={e => set('amount', e.target.value)} placeholder="0" className="mt-1.5" />
              {willOver && form.amount && <p className="text-xs text-amber-600 mt-1 flex items-center gap-1"><AlertTriangle size={11} />{T.overdraft} ({fmt(currentBalance)})</p>}
            </div>
            <div><Label className="text-sm font-medium">{T.date} *</Label><Input type="date" value={form.date} onChange={e => set('date', e.target.value)} className="mt-1.5" /></div>
          </div>
          <div>
            <Label className="text-sm font-medium">{T.category}</Label>
            <Select value={form.category} onValueChange={v => set('category', v)}>
              <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
              <SelectContent>{EXPENSE_CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-sm font-medium">Receipt / {T.proof}</Label>
            <button type="button" onClick={() => fileRef.current?.click()}
              className={cn('mt-1.5 w-full flex items-center justify-center gap-2 px-3 py-2.5 border-2 border-dashed rounded-xl text-sm transition-colors', form.proof_url ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-border text-muted-foreground hover:bg-muted')}>
              {uploading ? <><Loader2 size={14} className="animate-spin" />{T.uploading}</> : form.proof_url ? <><CheckCircle size={14} />{T.uploaded}</> : <><Upload size={14} />{T.uploadReceipt}</>}
            </button>
            {form.proof_url && <button type="button" onClick={() => setProofZoomUrl(form.proof_url)} className="text-xs text-primary flex items-center gap-1 mt-1"><Eye size={11} />{T.viewProof}</button>}
            <input ref={fileRef} type="file" accept="image/*,.pdf" className="hidden" onChange={upload} />
          </div>
          <div><Label className="text-sm font-medium">{T.notes}</Label><Textarea value={form.notes} onChange={e => set('notes', e.target.value)} placeholder={T.optionalNotes} className="mt-1.5" rows={2} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{T.cancel}</Button>
          <Button variant="destructive" disabled={loading || uploading || !form.description || !form.amount || !form.campaign_id}
            onClick={() => onSubmit({ description: form.description, amount: parseFloat(form.amount), date: form.date, category: form.category, notes: form.notes || null, proof_url: form.proof_url || null, campaign_id: form.campaign_id })}>
            {loading ? <><Loader2 size={14} className="animate-spin mr-1.5" />{T.saving}</> : isEdit ? T.update : T.addExpenseTitle}
          </Button>
        </DialogFooter>
      </DialogContent>
      {proofZoomUrl && (
        <MediaLightbox items={[{ url: proofZoomUrl, type: 'image' }]} onClose={() => setProofZoomUrl(null)} />
      )}
    </Dialog>
  );
};

// ─── Campaign Dialog (Create + Edit) ─────────────────────────────────────────
const CampaignDialog: React.FC<{
  open: boolean; onClose: () => void; villageId: string;
  editData?: Campaign | null;
  onSubmit: (d: Record<string, unknown>) => void; loading: boolean;
}> = ({ open, onClose, villageId, editData, onSubmit, loading }) => {
  const { T } = useLang();
  const isEdit = !!editData;
  const blank = { title: '', description: '', target_amount: '', image_urls: [] as string[] };
  const [form, setForm] = useState(blank);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (k: string, v: unknown) => setForm(p => ({ ...p, [k]: v }));

  useOverlayBackNavigation(open, onClose, 'campaign-dialog');

  React.useEffect(() => {
    if (!open) return;
    if (editData) setForm({ title: editData.title, description: editData.description ?? '', target_amount: editData.target_amount ? String(editData.target_amount) : '', image_urls: editData.image_urls ?? [] });
    else setForm(blank);
  }, [open, editData]);

  const uploadImgs = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 3 - form.image_urls.length); if (!files.length) return; setUploading(true);
    try { const urls: string[] = []; for (const f of files) { const c = await compressImage(f, 'post'); const publicUrl = await uploadFile(c); urls.push(publicUrl); } set('image_urls', [...form.image_urls, ...urls].slice(0, 3)); toast.success(`${urls.length} చిత్రాలు అప్‌లోడ్ అయ్యాయి`); }
    catch (err: any) { toast.error('Upload failed: ' + err.message); } finally { setUploading(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Target size={18} className="text-primary" />{isEdit ? T.editCampaignTitle : T.createCampaignTitle}</DialogTitle></DialogHeader>
        <div className="space-y-4 pb-2">
          <div><Label>{T.campaignTitle} *</Label><Input value={form.title} onChange={e => set('title', e.target.value)} placeholder="ఉదా: దేవాలయ పునరుద్ధరణ నిధి" className="mt-1.5" /></div>
          <div><Label>వివరణ</Label><Textarea value={form.description} onChange={e => set('description', e.target.value)} placeholder="ఏ కోసం నిధులు సేకరిస్తున్నారు?" className="mt-1.5" rows={3} /></div>
          <div><Label>{T.targetAmount} (₹)</Label><Input type="number" value={form.target_amount} onChange={e => set('target_amount', e.target.value)} placeholder={T.leaveBlank} className="mt-1.5" /></div>
          <div>
            <Label>{T.campaignImages} <span className="text-xs font-normal text-muted-foreground">{T.maxImages}</span></Label>
            <div className="mt-1.5">
              {form.image_urls.length > 0 && (
                <div className="grid grid-cols-3 gap-2 mb-2">
                  {form.image_urls.map((url, i) => (
                    <div key={i} className="relative group rounded-xl overflow-hidden aspect-video bg-muted">
                      <img src={url} alt="" className="w-full h-full object-contain" />
                      <button onClick={() => set('image_urls', form.image_urls.filter((_, idx) => idx !== i))} className="absolute top-1 right-1 w-5 h-5 bg-black/60 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"><X size={10} className="text-white" /></button>
                    </div>
                  ))}
                </div>
              )}
              {form.image_urls.length < 3 && (
                <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center gap-2 px-3 py-2 border border-dashed border-border rounded-xl text-sm text-muted-foreground hover:bg-muted transition-colors w-full justify-center">
                  {uploading ? <><Loader2 size={14} className="animate-spin" />{T.uploading}</> : <><Camera size={14} />{T.uploadImages}</>}
                </button>
              )}
              <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={uploadImgs} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{T.cancel}</Button>
          <Button className="btn-primary-gradient" disabled={loading || uploading || !form.title}
            onClick={() => onSubmit({ title: form.title, description: form.description || null, target_amount: form.target_amount ? parseFloat(form.target_amount) : null, image_urls: form.image_urls.length > 0 ? form.image_urls : null })}>
            {loading ? <><Loader2 size={14} className="animate-spin mr-1.5" />{T.saving}</> : isEdit ? T.update : T.createCampaignTitle}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

// ─── Main Page ────────────────────────────────────────────────────────────────
const DonationsPageInner: React.FC = () => {
  const { profile, role } = useAuth();
  const { currentVillage, refreshVillage } = useVillage();
  const qc = useQueryClient();
  const { T } = useLang();

  const isSuperAdmin = role === 'super_admin';
  const isAdmin      = role === 'admin';
  const isModerator  = role === 'moderator';
  const canView      = !!profile;

  const [view,   setView]   = useState<View>('dashboard');
  const [selCamp, setSelCamp] = useState<Campaign | null>(null);
  const [search,  setSearch]  = useState('');

  const [donDlg,  setDonDlg]  = useState<{ open: boolean; edit?: Donation | null }>({ open: false });
  const [expDlg,  setExpDlg]  = useState<{ open: boolean; edit?: Expense | null }>({ open: false });
  const [campDlg, setCampDlg] = useState<{ open: boolean; edit?: Campaign | null }>({ open: false });
  const [showPerms, setShowPerms] = useState(false);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [delTarget, setDelTarget] = useState<{ type: 'campaign' | 'donation' | 'expense'; item: Campaign | Donation | Expense } | null>(null);

  const closeCampaignDetail = useCallback(() => {
    setView('dashboard');
    setSelCamp(null);
  }, []);

  const villageId        = currentVillage?.id;
  const donationsEnabled = (currentVillage as any)?.donations_enabled ?? false;
  const upiId            = (currentVillage as any)?.upi_id ?? null;
  const qrCodeUrl        = (currentVillage as any)?.qr_code_url ?? null;

  const { data: adminPerms = { can_edit_campaign: false, can_delete_campaign: false } } = useQuery<AdminPermissions>({
    queryKey: ['aperms', profile?.user_id, villageId],
    queryFn: async () => { const { data, error } = await supabase.from('admin_permissions').select('can_edit_campaign,can_delete_campaign').eq('user_id', profile!.user_id).eq('village_id', villageId!).single(); if (error && error.code !== 'PGRST116') throw error; return data ?? { can_edit_campaign: false, can_delete_campaign: false }; },
    enabled: !!profile?.user_id && !!villageId && isAdmin,
  });

  const canEditCamp   = isSuperAdmin || (isAdmin && adminPerms.can_edit_campaign);
  const canDeleteCamp = isSuperAdmin || (isAdmin && adminPerms.can_delete_campaign);
  const canAddDon     = isSuperAdmin || isAdmin || isModerator;
  const canAddExp     = isSuperAdmin || isAdmin || isModerator;
  const canEditItems  = isSuperAdmin || (isAdmin && adminPerms.can_edit_campaign);
  const canDelItems   = isSuperAdmin || (isAdmin && adminPerms.can_delete_campaign);

  const { data: campaigns   = [] } = useQuery<Campaign[]>({ queryKey: ['camps', villageId], queryFn: async () => { const { data } = await supabase.from('donation_campaigns').select('*').eq('village_id', villageId!).order('created_at', { ascending: false }); return data ?? []; }, enabled: !!villageId && donationsEnabled && canView });
  const { data: allDonations = [] } = useQuery<Donation[]>({ queryKey: ['dons', villageId], queryFn: async () => { const { data, error } = await supabase.from('donations').select('*').eq('village_id', villageId!).order('date', { ascending: false }); if (error) throw error; return data ?? []; }, enabled: !!villageId && donationsEnabled && canView });
  const { data: allExpenses  = [] } = useQuery<Expense[]>({ queryKey: ['exps', villageId], queryFn: async () => { const { data, error } = await supabase.from('expenses').select('*').eq('village_id', villageId!).order('date', { ascending: false }); if (error) throw error; return data ?? []; }, enabled: !!villageId && canView });

  const filteredCamps  = useMemo(() => campaigns.filter(c => c.title.toLowerCase().includes(search.toLowerCase())), [campaigns, search]);
  const campDons       = useMemo(() => selCamp ? allDonations.filter(d => d.campaign_id === selCamp.id) : [], [allDonations, selCamp]);
  const campExps       = useMemo(() => selCamp ? allExpenses.filter(e => e.campaign_id === selCamp.id) : [], [allExpenses, selCamp]);
  const campStats      = useMemo(() => selCamp ? svc.stats(allDonations, allExpenses, selCamp.id) : null, [allDonations, allExpenses, selCamp]);
  const globalBalance  = useMemo(() => allDonations.reduce((s, d) => s + Number(d.amount), 0) - allExpenses.reduce((s, e) => s + Number(e.amount), 0), [allDonations, allExpenses]);

  // Mutations
  const toggleM  = useMutation({ mutationFn: async (enable: boolean) => { const { error } = await supabase.from('villages').update({ donations_enabled: enable }).eq('id', villageId!); if (error) throw error; }, onSuccess: async (_, enable) => { await refreshVillage(); qc.invalidateQueries({ queryKey: ['villages'] }); toast.success(enable ? T.systemOn : T.systemOff); }, onError: () => toast.error('Setting update failed') });

  const addDon    = useMutation({ mutationFn: async (d: Record<string, unknown>) => { const { error } = await supabase.from('donations').insert({ ...d, village_id: villageId!, added_by: profile!.user_id }); if (error) throw error; }, onSuccess: () => { qc.invalidateQueries({ queryKey: ['dons', villageId] }); toast.success(T.donationAdded); setDonDlg({ open: false }); }, onError: (e: Error) => toast.error(e.message) });
  const updDon    = useMutation({ mutationFn: async ({ id, data }: { id: string; data: Record<string, unknown> }) => { const { error } = await supabase.from('donations').update(data).eq('id', id); if (error) throw error; }, onSuccess: () => { qc.invalidateQueries({ queryKey: ['dons', villageId] }); toast.success(T.donationUpdated); setDonDlg({ open: false }); }, onError: (e: Error) => toast.error(e.message) });
  const delDon    = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('donations').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['dons', villageId] }); toast.success(T.donationDeleted); setDelTarget(null); },
    onError: (e: Error) => toast.error(e.message)
  });

  const addExp    = useMutation({ mutationFn: async (d: Record<string, unknown>) => { const { error } = await supabase.from('expenses').insert({ ...d, village_id: villageId!, responsible_admin: profile!.user_id }); if (error) throw error; }, onSuccess: () => { qc.invalidateQueries({ queryKey: ['exps', villageId] }); toast.success(T.expenseAdded); setExpDlg({ open: false }); }, onError: (e: Error) => toast.error(e.message) });
  const updExp    = useMutation({ mutationFn: async ({ id, data }: { id: string; data: Record<string, unknown> }) => { const { error } = await supabase.from('expenses').update(data).eq('id', id); if (error) throw error; }, onSuccess: () => { qc.invalidateQueries({ queryKey: ['exps', villageId] }); toast.success(T.expenseUpdated); setExpDlg({ open: false }); }, onError: (e: Error) => toast.error(e.message) });
  const delExp    = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('expenses').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['exps', villageId] }); toast.success(T.expenseDeleted); setDelTarget(null); },
    onError: (e: Error) => toast.error(e.message)
  });

  const addCamp   = useMutation({ mutationFn: async (d: Record<string, unknown>) => { const { error } = await supabase.from('donation_campaigns').insert({ ...d, village_id: villageId!, created_by: profile!.user_id, is_active: true }); if (error) throw error; }, onSuccess: () => { qc.invalidateQueries({ queryKey: ['camps', villageId] }); toast.success(T.campaignCreated); setCampDlg({ open: false }); }, onError: (e: Error) => toast.error(e.message) });
  const updCamp   = useMutation({ mutationFn: async ({ id, data }: { id: string; data: Record<string, unknown> }) => { const { error } = await supabase.from('donation_campaigns').update(data).eq('id', id); if (error) throw error; }, onSuccess: () => { qc.invalidateQueries({ queryKey: ['camps', villageId] }); toast.success(T.campaignUpdated); setCampDlg({ open: false }); }, onError: (e: Error) => toast.error(e.message) });
  const delCamp   = useMutation({
    mutationFn: async (id: string) => {
      // Delete child donations & expenses first, then delete campaign
      await supabase.from('donations').delete().eq('campaign_id', id);
      await supabase.from('expenses').delete().eq('campaign_id', id);
      const { error } = await supabase.from('donation_campaigns').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['camps', villageId] });
      qc.invalidateQueries({ queryKey: ['dons', villageId] });
      qc.invalidateQueries({ queryKey: ['exps', villageId] });
      toast.success(T.campaignDeleted);
      if (selCamp?.id === (delTarget?.item as Campaign)?.id) { setSelCamp(null); setView('dashboard'); }
      setDelTarget(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleDonSubmit = useCallback((data: Record<string, unknown>) => { donDlg.edit ? updDon.mutate({ id: donDlg.edit.id, data }) : addDon.mutate(data); }, [donDlg.edit]);
  const handleExpSubmit = useCallback((data: Record<string, unknown>) => { expDlg.edit ? updExp.mutate({ id: expDlg.edit.id, data }) : addExp.mutate(data); }, [expDlg.edit]);
  const handleCampSubmit = useCallback((data: Record<string, unknown>) => { campDlg.edit ? updCamp.mutate({ id: campDlg.edit.id, data }) : addCamp.mutate(data); }, [campDlg.edit]);
  const handleExport = useCallback((type: 'donations' | 'expenses') => {
    if (type === 'donations') svc.csv(campDons.map(d => ({ donor_name: d.donor_name, amount: d.amount, date: d.date, payment_method: d.payment_method, notes: d.notes ?? '' })), `donations-${selCamp?.title}`);
    else svc.csv(campExps.map(e => ({ description: e.description, amount: e.amount, date: e.date, category: e.category, notes: e.notes ?? '' })), `expenses-${selCamp?.title}`);
  }, [campDons, campExps, selCamp]);
  const handlePdfExport = useCallback((mode: PdfLangMode) => {
    if (!selCamp || !currentVillage) return;
    openDonationPdfReport({
      mode,
      villageName: currentVillage.name,
      campaign: selCamp,
      donations: campDons,
      expenses: campExps,
      stats: campStats ?? svc.stats(allDonations, allExpenses, selCamp.id),
    });
  }, [allDonations, allExpenses, campDons, campExps, campStats, currentVillage, selCamp]);

  useOverlayBackNavigation(view === 'campaign_detail' && !!selCamp, closeCampaignDetail, 'donation-campaign-detail');

  const handleConfirmDel = () => {
    if (!delTarget) return;
    if (delTarget.type === 'campaign') delCamp.mutate((delTarget.item as Campaign).id);
    if (delTarget.type === 'donation') delDon.mutate((delTarget.item as Donation).id);
    if (delTarget.type === 'expense')  delExp.mutate((delTarget.item as Expense).id);
  };
  const delLoading = delCamp.isPending || delDon.isPending || delExp.isPending;

  // ── Disabled screens ──────────────────────────────────────────────────────
  if (!donationsEnabled && !isSuperAdmin) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-8 text-center">
        <div className="w-20 h-20 rounded-2xl bg-muted flex items-center justify-center mb-5"><Lock size={32} className="text-muted-foreground" /></div>
        <h2 className="text-xl font-bold mb-2">{T.systemInactive}</h2>
        <p className="text-muted-foreground text-sm max-w-sm">{T.systemInactiveDesc}</p>
      </div>
    );
  }
  if (!donationsEnabled && isSuperAdmin) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-8 text-center">
        <div className="w-20 h-20 rounded-2xl bg-amber-50 flex items-center justify-center mb-5"><Lock size={32} className="text-amber-600" /></div>
        <h2 className="text-xl font-bold mb-2">{T.systemDisabled}</h2>
        <p className="text-muted-foreground text-sm mb-6 max-w-md">{T.systemDisabledDesc}</p>
        <Button className="btn-primary-gradient" onClick={() => toggleM.mutate(true)} disabled={toggleM.isPending}>
          {toggleM.isPending ? <Loader2 size={16} className="animate-spin mr-2" /> : <Unlock size={16} className="mr-2" />}{T.enable}
        </Button>
      </div>
    );
  }

  // ── Campaign detail ───────────────────────────────────────────────────────
  if (view === 'campaign_detail' && selCamp && campStats) {
    const idx = campaigns.findIndex(c => c.id === selCamp.id);
    return (
      <div className="p-4 lg:p-6 max-w-5xl mx-auto">
        <CampaignDetailView
          campaign={selCamp} donations={campDons} expenses={campExps}
          stats={campStats} colorIndex={idx}
          canAddDonation={canAddDon} canAddExpense={canAddExp}
          canEdit={canEditItems} canDelete={canDelItems}
          onBack={closeCampaignDetail}
          onAddDonation={() => setDonDlg({ open: true })}
          onAddExpense={() => setExpDlg({ open: true })}
          onDeleteCampaign={() => setDelTarget({ type: 'campaign', item: selCamp })}
          onEditDonation={d  => setDonDlg({ open: true, edit: d })}
          onDeleteDonation={d => setDelTarget({ type: 'donation', item: d })}
          onEditExpense={e   => setExpDlg({ open: true, edit: e })}
          onDeleteExpense={e  => setDelTarget({ type: 'expense', item: e })}
          onExport={handleExport}
          onExportPdf={handlePdfExport}
        />
        <DonationDialog open={donDlg.open} onClose={() => setDonDlg({ open: false })} campaigns={campaigns} defaultCampaignId={selCamp.id} upiId={upiId} qrCodeUrl={qrCodeUrl} villageId={villageId!} editData={donDlg.edit} onSubmit={handleDonSubmit} loading={addDon.isPending || updDon.isPending} />
        <ExpenseDialog open={expDlg.open} onClose={() => setExpDlg({ open: false })} campaigns={campaigns} defaultCampaignId={selCamp.id} villageId={villageId!} currentBalance={campStats.balance} editData={expDlg.edit} onSubmit={handleExpSubmit} loading={addExp.isPending || updExp.isPending} />
        <ConfirmDialog open={!!delTarget} onClose={() => setDelTarget(null)} onConfirm={handleConfirmDel} loading={delLoading}
          title={delTarget?.type === 'donation' ? T.deleteDonation : T.deleteExpense}
          description={T.deleteConfirm} />
      </div>
    );
  }

  // ── Dashboard ─────────────────────────────────────────────────────────────
  return (
    <div className="p-4 lg:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">{T.pageTitle}</h1>
          <p className="text-muted-foreground text-xs sm:text-sm mt-0.5">{T.pageSubtitle} · {currentVillage?.name}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="w-full sm:w-auto flex justify-end sm:justify-start">
            <LangToggle />
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowAuditModal(true)}
            className="flex-1 sm:flex-initial min-w-[200px] sm:min-w-0 text-xs whitespace-nowrap border-emerald-500/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
          >
            <FileText size={14} className="mr-1.5 shrink-0" />
            ఆడిట్ నివేదిక (Audit Report)
          </Button>
          {isSuperAdmin && (
            <Button variant="outline" size="sm" onClick={() => setShowPerms(true)} className="flex-1 sm:flex-initial text-xs whitespace-nowrap">
              <Shield size={14} className="mr-1.5 shrink-0" />{T.permissions}
            </Button>
          )}
          {canAddExp && campaigns.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => setExpDlg({ open: true })} className="flex-1 sm:flex-initial border-red-200 text-red-600 hover:bg-red-50 text-xs whitespace-nowrap">
              <TrendingDown size={14} className="mr-1.5 shrink-0" />{T.addExpense}
            </Button>
          )}
          {canAddDon && campaigns.length > 0 && (
            <Button size="sm" onClick={() => setDonDlg({ open: true })} className="flex-1 sm:flex-initial bg-emerald-600 hover:bg-emerald-700 text-white text-xs whitespace-nowrap">
              <Plus size={14} className="mr-1.5 shrink-0" />{T.addDonation}
            </Button>
          )}
          {(isSuperAdmin || isAdmin) && (
            <Button size="sm" onClick={() => setCampDlg({ open: true })} className="w-full sm:w-auto btn-primary-gradient text-xs whitespace-nowrap">
              <Target size={14} className="mr-1.5 shrink-0" />{T.newCampaign}
            </Button>
          )}
          {isSuperAdmin && (
            <Button variant="outline" size="sm" onClick={() => toggleM.mutate(false)} disabled={toggleM.isPending} className="w-full sm:w-auto text-destructive border-destructive/40 hover:bg-destructive/10 text-xs whitespace-nowrap">
              <Lock size={14} className="mr-1.5 shrink-0" />{T.disable}
            </Button>
          )}
        </div>
      </div>

      {campaigns.length > 0 && <GlobalStatsBar donations={allDonations} expenses={allExpenses} campaigns={campaigns} />}

      {/* Campaign grid */}
      <div>
        <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
          <h2 className="font-semibold text-foreground flex items-center gap-2"><LayoutGrid size={15} className="text-primary" />{T.campaigns} ({filteredCamps.length})</h2>
          {campaigns.length > 3 && <SearchBar value={search} onChange={setSearch} placeholder={T.campaigns + '...'} />}
        </div>
        {campaigns.length === 0
          ? <EmptyState icon={<Target size={28} className="text-muted-foreground" />} title={T.noCampaigns} description={T.noCampaignsDesc}
              action={(isSuperAdmin || isAdmin) && <Button onClick={() => setCampDlg({ open: true })} className="btn-primary-gradient"><Plus size={14} className="mr-1.5" />{T.createFirst}</Button>} />
          : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredCamps.map((c, i) => (
                <CampaignCard key={c.id} campaign={c} stats={svc.stats(allDonations, allExpenses, c.id)} colorIndex={i}
                  canEdit={canEditCamp} canDelete={canDeleteCamp}
                  onClick={() => { setSelCamp(c); setView('campaign_detail'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                  onEdit={() => setCampDlg({ open: true, edit: c })}
                  onDelete={() => setDelTarget({ type: 'campaign', item: c })} />
              ))}
            </div>
          )}
      </div>

      {(allDonations.length > 0 || allExpenses.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <RecentTransactions donations={allDonations} expenses={allExpenses} campaigns={campaigns} />
          <TopDonorsList donations={allDonations} />
        </div>
      )}

      {/* Dialogs */}
      <CampaignDialog open={campDlg.open} onClose={() => setCampDlg({ open: false })} villageId={villageId!} editData={campDlg.edit} onSubmit={handleCampSubmit} loading={addCamp.isPending || updCamp.isPending} />
      <DonationDialog open={donDlg.open} onClose={() => setDonDlg({ open: false })} campaigns={campaigns} upiId={upiId} qrCodeUrl={qrCodeUrl} villageId={villageId!} editData={donDlg.edit} onSubmit={handleDonSubmit} loading={addDon.isPending || updDon.isPending} />
      <ExpenseDialog open={expDlg.open} onClose={() => setExpDlg({ open: false })} campaigns={campaigns} villageId={villageId!} currentBalance={globalBalance} editData={expDlg.edit} onSubmit={handleExpSubmit} loading={addExp.isPending || updExp.isPending} />
      {isSuperAdmin && <PermissionManagerDialog open={showPerms} onClose={() => setShowPerms(false)} villageId={villageId!} />}
      <FinancialAuditExportModal
        isOpen={showAuditModal}
        onClose={() => setShowAuditModal(false)}
        villageName={currentVillage?.name ?? 'Village'}
        campaigns={campaigns}
        donations={allDonations}
        expenses={allExpenses}
      />
      <ConfirmDialog open={!!delTarget} onClose={() => setDelTarget(null)} onConfirm={handleConfirmDel} loading={delLoading}
        title={delTarget?.type === 'campaign' ? T.deleteCampaign : delTarget?.type === 'donation' ? T.deleteDonation : T.deleteExpense}
        description={delTarget?.type === 'campaign'
          ? `"${(delTarget?.item as Campaign)?.title}" — ${T.deleteCampaignDesc}`
          : T.deleteConfirm} />
    </div>
  );
};

// ─── Root wrapper with language context ──────────────────────────────────────
const DonationsPage: React.FC = () => {
  const [lang, setLang] = useState<'te' | 'en'>('te');
  const toggle = useCallback(() => setLang(l => l === 'te' ? 'en' : 'te'), []);
  return (
    <LangCtx.Provider value={{ lang, toggle }}>
      <DonationsPageInner />
    </LangCtx.Provider>
  );
};

export default DonationsPage;
