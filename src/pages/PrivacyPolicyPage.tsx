import React from 'react';
import { Link } from 'react-router-dom';
import { Shield, ArrowLeft, Lock, Trash2, MapPin, Camera, Bell, FileText, CheckCircle2, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import varadayapalliLogo from '@/assets/varadayapalli-logo.png';

export const PrivacyPolicyPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Header */}
      <header className="border-b border-border bg-card/60 backdrop-blur sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link to="/feed" className="flex items-center gap-2 group">
              <img src={varadayapalliLogo} alt="Village Connect Hub" className="w-8 h-8 rounded-lg object-contain" />
              <div className="flex flex-col">
                <span className="font-bold text-base leading-tight group-hover:text-primary transition-colors">Village Connect Hub</span>
                <span className="text-[10px] text-muted-foreground">గ్రామ కనెక్ట్ • Varadayapalli</span>
              </div>
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
              <Link to="/feed">
                <ArrowLeft size={14} />
                Back to App
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-8 space-y-8">
        {/* Hero Section */}
        <div className="text-center space-y-3 pb-6 border-b border-border">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
            <Shield size={14} />
            <span>Official Privacy Policy</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Privacy Policy</h1>
          <p className="text-sm text-muted-foreground max-w-xl mx-auto">
            Village Connect Hub (<span className="font-mono text-xs">com.village.app</span>) is dedicated to protecting the privacy and personal data of our village community members.
          </p>
          <p className="text-xs text-muted-foreground">
            Effective Date: September 19, 2026 • Version 1.0.511
          </p>
        </div>

        {/* Section 1: Overview */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold flex items-center gap-2 text-foreground">
            <FileText size={18} className="text-primary" />
            1. Overview and Scope
          </h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            This Privacy Policy explains how Village Connect Hub collects, uses, protects, and discloses personal information when you use our mobile application (Android Package ID: <code className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded">com.village.app</code>) and our associated web application accessible at <code className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded">https://varadayapalli.vercel.app</code>.
          </p>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Village Connect Hub is a private, community-focused platform designed exclusively for residents and administrators of Varadayapalli village to coordinate local announcements, public grievances, community events, and developmental projects. We do not sell user data, run third-party advertising networks, or track users across unaffiliated platforms.
          </p>
        </section>

        {/* Section 2: Data Collection */}
        <section className="space-y-4">
          <h2 className="text-lg font-bold flex items-center gap-2 text-foreground">
            <Lock size={18} className="text-primary" />
            2. Information We Collect
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="p-4 rounded-xl border border-border bg-card space-y-2">
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-500" />
                Account & Profile Information (Required)
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                When you register, we collect your <strong>full name</strong> and <strong>mobile phone number</strong> for authentication and identity verification by village administrators. You may optionally provide a bio, occupation, and profile photo.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-border bg-card space-y-2">
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <MapPin size={16} className="text-amber-500" />
                Location Information (Optional)
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                We access coarse/fine location <strong>only in the foreground</strong> and only when you explicitly use the Village Check-In feature to verify physical presence within village boundaries. <strong>We never track your background location.</strong>
              </p>
            </div>

            <div className="p-4 rounded-xl border border-border bg-card space-y-2">
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <Camera size={16} className="text-blue-500" />
                Photos, Videos & Voice Memos (Optional)
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                When you post updates, submit civic complaints, share village memories, or attach documents, we process the media files you choose to upload. Media is uploaded only with your explicit user action.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-border bg-card space-y-2">
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <Bell size={16} className="text-purple-500" />
                Push Notification Tokens (Optional)
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                If you grant notification permission, we store an anonymous Firebase Cloud Messaging (FCM) registration token to deliver critical village alerts, announcements, and complaint status updates to your device.
              </p>
            </div>
          </div>
        </section>

        {/* Section 3: Third-Party Processors */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold flex items-center gap-2 text-foreground">
            <Shield size={18} className="text-primary" />
            3. Third-Party Service Providers
          </h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            To deliver reliable services, Village Connect Hub securely utilizes the following trusted cloud infrastructure providers:
          </p>
          <ul className="space-y-2 text-sm text-muted-foreground list-disc list-inside">
            <li><strong>Supabase (PostgreSQL & Auth):</strong> Cloud database hosting, user authentication, and secure session management.</li>
            <li><strong>Cloudinary:</strong> Secure cloud storage, compression, and delivery for user-uploaded community images and videos.</li>
            <li><strong>Google Firebase (FCM):</strong> Transport service for push notifications to Android devices.</li>
            <li><strong>Vercel:</strong> Web hosting infrastructure and Over-The-Air (OTA) web bundle delivery.</li>
          </ul>
        </section>

        {/* Section 4: Data Security */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold flex items-center gap-2 text-foreground">
            <Lock size={18} className="text-primary" />
            4. Data Security & Storage
          </h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            All network communication between the app and backend services is strictly encrypted using modern HTTPS / TLS 1.3 encryption. Passwords and sensitive session tokens are securely hashed and never stored in plain text. Database access is guarded by Row Level Security (RLS) policies ensuring users can only access authorized community resources.
          </p>
        </section>

        {/* Section 5: Account & Data Deletion */}
        <section className="space-y-3 p-5 rounded-2xl border border-border bg-card">
          <h2 className="text-lg font-bold flex items-center gap-2 text-foreground">
            <Trash2 size={18} className="text-destructive" />
            5. Account and Data Deletion Rights
          </h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            In compliance with Google Play Store User Data policies, users have the absolute right to request permanent deletion of their account and associated personal data at any time.
          </p>
          <div className="space-y-2 pt-2">
            <p className="text-sm font-semibold text-foreground">How to delete your account:</p>
            <ul className="space-y-1.5 text-xs text-muted-foreground list-disc list-inside">
              <li><strong>Within the App:</strong> Navigate to <strong>Profile &gt; Account Actions &gt; Delete Account</strong> and confirm deletion.</li>
              <li><strong>Via the Web:</strong> You can submit an online deletion request directly at <Link to="/delete-account" className="text-primary hover:underline font-medium">https://varadayapalli.vercel.app/delete-account</Link>.</li>
            </ul>
          </div>
          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-900 dark:text-amber-200 mt-2 flex items-start gap-2">
            <AlertCircle size={16} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <span>
              <strong>Note on Financial Transparency Records:</strong> Official village development records (such as community donations and public developmental project expenditures) are preserved in permanent village accounting logs for civic audit compliance.
            </span>
          </div>
        </section>

        {/* Section 6: Contact */}
        <section className="space-y-3 pt-4 border-t border-border">
          <h2 className="text-lg font-bold text-foreground">6. Contact & Support</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            For questions regarding this Privacy Policy, your personal data, or account deletion assistance, contact the Varadayapalli Village Administration team at:
          </p>
          <div className="p-4 rounded-xl border border-border bg-card text-xs space-y-1 text-muted-foreground">
            <p><strong className="text-foreground">App Name:</strong> Village Connect Hub</p>
            <p><strong className="text-foreground">Community:</strong> Varadayapalli Grama Panchayat</p>
            <p><strong className="text-foreground">Support & Privacy Contact:</strong> <code className="text-xs bg-muted px-1.5 py-0.5 rounded">harikrishnareddy5555@gmail.com</code></p>
            <p><strong className="text-foreground">Website:</strong> <a href="https://varadayapalli.vercel.app" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">https://varadayapalli.vercel.app</a></p>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground">
        <div className="max-w-4xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>© 2026 Village Connect Hub • Varadayapalli</span>
          <div className="flex items-center gap-4">
            <Link to="/privacy" className="hover:text-foreground transition-colors font-medium">Privacy Policy</Link>
            <span>•</span>
            <Link to="/delete-account" className="hover:text-foreground transition-colors font-medium">Delete Account</Link>
            <span>•</span>
            <Link to="/feed" className="hover:text-foreground transition-colors font-medium">App Feed</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default PrivacyPolicyPage;
