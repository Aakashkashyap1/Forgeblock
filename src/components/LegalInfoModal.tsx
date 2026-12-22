import { useState } from 'react';
import { FileText, Info, ShieldCheck, Trash2, X } from 'lucide-react';

export type LegalTab = 'privacy' | 'terms' | 'info';

interface LegalInfoModalProps {
  initialTab: LegalTab;
  savedCount: number;
  onDeleteAllData: () => void;
  onClose: () => void;
}

const APP_VERSION = '1.0.0';
const EFFECTIVE_DATE = 'December 22, 2026';

export function LegalInfoModal({
  initialTab,
  savedCount,
  onDeleteAllData,
  onClose,
}: LegalInfoModalProps) {
  const [activeTab, setActiveTab] = useState<LegalTab>(initialTab);
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Play Store Legal Information, Privacy Policy, and Terms"
        className="w-full max-w-2xl bg-[#11161e] border border-slate-700 rounded-lg shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
          <div>
            <h2 className="font-display text-lg font-bold tracking-wide text-slate-100">
              ForgeBlock — Store Information &amp; Policies
            </h2>
            <p className="text-[11px] text-slate-400 font-mono-num">
              Version {APP_VERSION} · Effective {EFFECTIVE_DATE}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close legal information"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-100 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex items-center gap-1 px-5 py-2.5 border-b border-slate-800 bg-[#0d1218] overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('privacy')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
              activeTab === 'privacy'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('terms')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
              activeTab === 'terms'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Terms &amp; Conditions
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('info')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
              activeTab === 'info'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Info className="w-3.5 h-3.5" />
            App &amp; Data Safety
          </button>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto thin-scroll space-y-4 text-[13px] leading-relaxed text-slate-300">
          {activeTab === 'privacy' && (
            <>
              <section className="space-y-1.5">
                <h3 className="font-display text-sm font-bold text-slate-100 uppercase tracking-wider">
                  1. Information We Collect
                </h3>
                <p>
                  ForgeBlock is designed with privacy first. We do <strong>not</strong> collect, require, or sell your name, phone number, home address, location, camera, microphone, contacts, or payment information. You can build, assemble, dyno test, and speed test engines without creating an account.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-display text-sm font-bold text-slate-100 uppercase tracking-wider">
                  2. Local Device Storage
                </h3>
                <p>
                  Your custom engine designs, transmission setups, and personal best dyno/speed test records are stored strictly on your own device using local browser storage (<code>localStorage</code>). This data never leaves your device unless you manually trigger an AI Lab request.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-display text-sm font-bold text-slate-100 uppercase tracking-wider">
                  3. Optional AI Lab Processing
                </h3>
                <p>
                  When you tap <strong>Build</strong> or <strong>Analyze Current Build</strong> in the AI Lab, only your typed engine description or numerical engine specification is sent securely over HTTPS to our backend service to generate a blueprint or tuning critique. Requests are processed statelessly without storing user history on our servers. Please do not include personal or sensitive information in AI prompts.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-display text-sm font-bold text-slate-100 uppercase tracking-wider">
                  4. Children&apos;s Privacy (Google Play Families Policy)
                </h3>
                <p>
                  ForgeBlock is suitable for general audiences (Everyone / 3+). We do not knowingly collect personal information from children under 13 years of age.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-display text-sm font-bold text-slate-100 uppercase tracking-wider">
                  5. Third-Party Services &amp; Ads
                </h3>
                <p>
                  ForgeBlock contains no third-party behavioral advertising SDKs and does not share device identifiers with ad networks.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-display text-sm font-bold text-slate-100 uppercase tracking-wider">
                  6. Data Deletion &amp; User Control
                </h3>
                <p>
                  In compliance with Google Play Data Safety requirements, you can permanently delete all locally saved engine builds and preferences from this device at any time using the button below.
                </p>
                <div className="pt-2">
                  {!confirmClear ? (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(true)}
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-700/60 text-rose-200 text-xs font-medium rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete All Saved Builds ({savedCount})
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 bg-rose-950/50 border border-rose-700/70 rounded p-2.5">
                      <span className="text-xs text-rose-200">
                        Permanently clear all saved builds from this device?
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteAllData();
                          setConfirmClear(false);
                        }}
                        className="px-3 py-1 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded cursor-pointer"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs rounded cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </section>

              <section className="space-y-1">
                <h3 className="font-display text-sm font-bold text-slate-100 uppercase tracking-wider">
                  7. Contact Developer
                </h3>
                <p>
                  For privacy questions, support requests, or data inquiries, contact:{' '}
                  <span className="font-mono-num text-amber-400">rajatcomunication@gmail.com</span>
                </p>
              </section>
            </>
          )}

          {activeTab === 'terms' && (
            <>
              <section className="space-y-1.5">
                <h3 className="font-display text-sm font-bold text-slate-100 uppercase tracking-wider">
                  1. Acceptance of Terms
                </h3>
                <p>
                  By downloading, opening, or playing ForgeBlock, you agree to these Terms &amp; Conditions and our Privacy Policy. If you do not agree, please discontinue use of the application.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-display text-sm font-bold text-slate-100 uppercase tracking-wider">
                  2. Simulation &amp; Entertainment Disclaimer
                </h3>
                <p>
                  All engine horsepower, torque, compression, fuel consumption, oil pressure, piston speed, and transmission speed test figures inside ForgeBlock are <strong>educational game simulations</strong>. Do <strong>not</strong> rely on in-game figures or AI tuning advice to build, modify, or operate real-world vehicles or machinery.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-display text-sm font-bold text-slate-100 uppercase tracking-wider">
                  3. Acceptable Use &amp; AI Lab Rules
                </h3>
                <p>
                  You agree not to abuse, reverse-engineer, spam, or submit harmful, illegal, or abusive prompts to the AI Lab features. Automated scraping or denial-of-service attempts against the backend service are strictly prohibited.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-display text-sm font-bold text-slate-100 uppercase tracking-wider">
                  4. Intellectual Property
                </h3>
                <p>
                  ForgeBlock&apos;s software code, 3D procedural models, user interface design, audio synthesis, and graphics remain the property of the developer. You retain rights to the creative names and custom specs you configure locally.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-display text-sm font-bold text-slate-100 uppercase tracking-wider">
                  5. AI-Generated Output &amp; Warranties
                </h3>
                <p>
                  The application is provided &ldquo;as is&rdquo; without warranties of any kind. AI-generated blueprints and critiques may occasionally contain inaccuracies and are provided solely for gameplay inspiration.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-display text-sm font-bold text-slate-100 uppercase tracking-wider">
                  6. Limitation of Liability &amp; Updates
                </h3>
                <p>
                  To the maximum extent permitted by law, the developer shall not be liable for any direct, indirect, or incidental damages arising from use of the app. We may update these Terms from time to time; continued use indicates acceptance of the revised Terms.
                </p>
              </section>
            </>
          )}

          {activeTab === 'info' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="bg-[#0b0f15] border border-slate-800 rounded p-3">
                  <div className="text-slate-500 uppercase text-[10px]">App Name</div>
                  <div className="text-slate-100 font-semibold mt-0.5">ForgeBlock: 3D Engine Builder</div>
                </div>
                <div className="bg-[#0b0f15] border border-slate-800 rounded p-3">
                  <div className="text-slate-500 uppercase text-[10px]">Version</div>
                  <div className="text-slate-100 font-mono-num font-semibold mt-0.5">{APP_VERSION}</div>
                </div>
                <div className="bg-[#0b0f15] border border-slate-800 rounded p-3">
                  <div className="text-slate-500 uppercase text-[10px]">Category</div>
                  <div className="text-slate-100 font-semibold mt-0.5">Simulation / Vehicles</div>
                </div>
                <div className="bg-[#0b0f15] border border-slate-800 rounded p-3">
                  <div className="text-slate-500 uppercase text-[10px]">Content Rating</div>
                  <div className="text-slate-100 font-semibold mt-0.5">Everyone (PEGI 3 / USK 0)</div>
                </div>
                <div className="bg-[#0b0f15] border border-slate-800 rounded p-3">
                  <div className="text-slate-500 uppercase text-[10px]">Permissions Required</div>
                  <div className="text-slate-100 font-semibold mt-0.5">Internet (optional, for AI Lab only)</div>
                </div>
                <div className="bg-[#0b0f15] border border-slate-800 rounded p-3">
                  <div className="text-slate-500 uppercase text-[10px]">Developer Support</div>
                  <div className="text-amber-400 font-mono-num font-semibold mt-0.5 truncate">
                    rajatcomunication@gmail.com
                  </div>
                </div>
              </div>

              <div className="bg-[#0b0f15] border border-slate-800 rounded p-3.5 space-y-2">
                <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-200">
                  Google Play Data Safety Summary
                </h3>
                <ul className="space-y-1.5 text-xs text-slate-300">
                  <li>
                    <span className="text-emerald-400 font-semibold">✓</span> No data shared with third-party advertisers or brokers.
                  </li>
                  <li>
                    <span className="text-emerald-400 font-semibold">✓</span> No personal identity, location, camera, mic, or financial data collected.
                  </li>
                  <li>
                    <span className="text-emerald-400 font-semibold">✓</span> Data encrypted in transit (HTTPS) when calling optional AI Lab features.
                  </li>
                  <li>
                    <span className="text-emerald-400 font-semibold">✓</span> Saved garage builds live locally on your device and can be deleted in one tap under Privacy Policy.
                  </li>
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
