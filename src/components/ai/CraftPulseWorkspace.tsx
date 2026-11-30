import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, BarChart3, Download, Info, TrendingUp } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CRAFTPULSE_ANALYTICS } from '../../data/seedData';
import { AiChatPanel } from './AiChatPanel';
import type { AiChatMessage, CraftPulseReport } from '../../types';

interface CraftPulseWorkspaceProps {
  messages: AiChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<AiChatMessage[]>>;
  report: CraftPulseReport | null;
  setReport: React.Dispatch<React.SetStateAction<CraftPulseReport | null>>;
  draftPrompt?: string;
  onDraftConsumed?: () => void;
}

export function CraftPulseWorkspace({
  messages,
  setMessages,
  report,
  setReport,
  draftPrompt,
  onDraftConsumed,
}: CraftPulseWorkspaceProps) {
  const { user, apiFetch, showToast } = useApp();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const roleScope = user?.role === 'ADMIN' ? 'ADMIN' : user?.role === 'ARTISAN' ? 'ARTISAN' : 'BUYER';

  const roleStarters =
    roleScope === 'ARTISAN'
      ? [
          'Which of my products are getting the most attention right now?',
          'What types of products are customers searching for across RUPANTARA?',
          'How can I improve my product listings and pricing to increase custom orders?',
        ]
      : roleScope === 'ADMIN'
        ? [
            'Compare craft category demand, product views, and customization rates across all studios',
            'Which search terms show unmet demand where we should onboard more Odisha artisans?',
            'Summarize platform orders, stock health, and top growth priorities for this quarter',
          ]
        : [
            'What Odisha crafts and product categories are getting the most customer interest right now?',
            'Which customizable designs are trending among younger shoppers on RUPANTARA?',
            'Compare interest across Saura textiles, Terracotta craft, and Sambalpuri handloom',
          ];

  async function handleSendMessage(text: string) {
    setError(null);
    const userMsg: AiChatMessage = {
      id: `cp-u-${Date.now()}`,
      role: 'user',
      text,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setLoading(true);

    try {
      const res = await apiFetch<{
        reply: string;
        followUpSuggestions: string[];
        report: CraftPulseReport;
      }>('/api/ai/pulse/chat', {
        method: 'POST',
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({
            role: m.role,
            text: m.text,
          })),
        }),
      });

      setReport(res.report);
      setMessages((prev) => [
        ...prev,
        {
          id: `cp-a-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          followUpSuggestions: res.followUpSuggestions || [],
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CRAFTPULSE could not analyze marketplace data.');
    } finally {
      setLoading(false);
    }
  }

  function handleExportReport() {
    if (!report) return;
    const text = [
      `RUPANTARA CRAFTPULSE — AI MARKET INTELLIGENCE REPORT`,
      `Scope: ${report.roleScope}`,
      `Headline: ${report.headline}`,
      ``,
      `Summary:`,
      report.summary,
      ``,
      `Key Findings:`,
      ...report.keyFindings.map((f) => `- ${f}`),
      ``,
      `Recommendations:`,
      ...report.recommendations.map((r) => `- ${r}`),
      ``,
      `Transparency Notice:`,
      report.dataDisclaimer,
    ].join('\n');

    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rupantara-craftpulse-report-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('CraftPulse intelligence report exported.', 'info');
  }

  function handleReset() {
    setReport(null);
    setError(null);
    setMessages([
      {
        id: 'cp-welcome-reset',
        role: 'assistant',
        text: `Namaskar! I am CRAFTPULSE (${roleScope} Intelligence Scope). Ask me about product attention, search terms, category demand, or listing improvements. I analyze RUPANTARA's live session records alongside clearly-labeled demonstration baselines and generate visual charts for every query.`,
        timestamp: new Date().toISOString(),
      },
    ]);
  }

  const activeChartData = report?.chartData?.length
    ? report.chartData
    : CRAFTPULSE_ANALYTICS.categoryDemand.map((d) => ({
        label: d.category,
        primary: d.orders,
        secondary: d.customizationRate,
      }));

  const chartTitle = report?.chartTitle || 'Baseline Category Orders vs Customization Rate (%) — Demo Data';
  const primaryLabel = report?.primaryMetricLabel || 'Demo Orders';
  const secondaryLabel = report?.secondaryMetricLabel ?? (report ? undefined : 'Customization %');
  const chartType = report?.chartType === 'line' ? 'line' : 'bar';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left: Conversational Market Intelligence Analyst */}
      <div className="lg:col-span-5">
        <AiChatPanel
          moduleCode={`Module 06 · AI Craft Market Intelligence · ${roleScope} View`}
          title="CRAFTPULSE"
          subtitle="Ask natural-language questions about product views, searches, category demand, or listing improvements. Generates live charts from platform + demo data."
          accentColor="#692C36"
          messages={messages}
          loading={loading}
          error={error}
          placeholder="Ask about top-viewed products, customer searches, or listing tips..."
          allowImageUpload={false}
          starterPrompts={roleStarters}
          onSendMessage={handleSendMessage}
          onResetConversation={handleReset}
          externalDraftPrompt={draftPrompt}
          onDraftConsumed={onDraftConsumed}
        />
      </div>

      {/* Right: Dynamic AI-Generated Visual Report + Transparent Baseline Charts */}
      <div className="lg:col-span-7 space-y-6">
        <div className="p-4 bg-[#EFE7D8] border border-[#29251F]/15 text-xs text-[#692C36] flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 flex-1 min-w-[240px]">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong>Demonstration Data Transparency: </strong>
              {report?.dataDisclaimer ||
                `${CRAFTPULSE_ANALYTICS.notice}. Live product views and searches recorded during your session are combined with clearly labeled demo baselines — never fabricated industry statistics.`}
            </div>
          </div>
          {(user?.role === 'ARTISAN' || user?.role === 'ADMIN') && (
            <Link
              to={user.role === 'ADMIN' ? '/dashboard/admin' : '/dashboard/artisan'}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#FBF8F2] border border-[#692C36]/30 text-[#692C36] font-medium hover:bg-[#692C36] hover:text-[#FBF8F2] transition-colors shrink-0"
            >
              Open {user.role === 'ADMIN' ? 'Admin' : 'Artisan'} Dashboard <ArrowRight className="w-3 h-3" />
            </Link>
          )}
        </div>

        {/* AI-Driven Dynamic Chart Canvas */}
        <div className="bg-[#FBF8F2] border border-[#29251F]/15 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-widest text-[#A64B35] inline-flex items-center gap-1.5">
                <BarChart3 className="w-3.5 h-3.5" />
                {report ? 'AI-Generated Visual Report' : 'Baseline Storefront Overview (Demo)'}
              </p>
              <h3 className="font-serif text-2xl text-[#29251F] mt-0.5">{chartTitle}</h3>
            </div>
            {report && (
              <button
                type="button"
                onClick={handleExportReport}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F7F1E6] border border-[#29251F]/20 text-xs font-medium text-[#29251F] hover:border-[#A64B35]"
              >
                <Download className="w-3.5 h-3.5" /> Export Report
              </button>
            )}
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartType === 'line' ? (
                <LineChart data={activeChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(41,37,31,0.1)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#665D52' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#665D52' }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="primary" name={primaryLabel} stroke="#A64B35" strokeWidth={2.5} />
                  {secondaryLabel && (
                    <Line
                      type="monotone"
                      dataKey="secondary"
                      name={secondaryLabel}
                      stroke="#53634A"
                      strokeWidth={2}
                    />
                  )}
                </LineChart>
              ) : (
                <BarChart data={activeChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(41,37,31,0.1)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#665D52' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#665D52' }} />
                  <Tooltip />
                  <Bar dataKey="primary" name={primaryLabel} fill="#A64B35" />
                  {secondaryLabel && <Bar dataKey="secondary" name={secondaryLabel} fill="#692C36" />}
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* Structured Findings & Actionable Recommendations */}
        {report ? (
          <div className="bg-[#FBF8F2] border border-[#C5A15B]/60 p-6 space-y-5 text-sm">
            <div className="space-y-1 border-b border-[#29251F]/10 pb-3">
              <p className="text-[11px] font-mono uppercase tracking-widest text-[#692C36]">
                {report.roleScope} Intelligence Brief
              </p>
              <h3 className="font-serif text-3xl text-[#29251F]">{report.headline}</h3>
              <p className="text-sm text-[#665D52] leading-relaxed">{report.summary}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
              <div className="p-4 bg-[#F7F1E6] border border-[#29251F]/10 space-y-2">
                <p className="font-semibold text-[#29251F] inline-flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-[#A64B35]" /> Key Findings
                </p>
                <ul className="space-y-1.5 text-[#665D52] list-disc list-inside leading-relaxed">
                  {report.keyFindings.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="p-4 bg-[#53634A]/10 border border-[#53634A]/25 space-y-2">
                <p className="font-semibold text-[#53634A]">Recommended Next Steps</p>
                <ul className="space-y-1.5 text-[#29251F] list-disc list-inside leading-relaxed">
                  {report.recommendations.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-[#FBF8F2] border border-[#29251F]/12 p-6 space-y-4">
            <h3 className="font-serif text-2xl text-[#29251F]">
              Monthly Heritage Discovery & Custom Order Trajectory (Demo Baseline)
            </h3>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={CRAFTPULSE_ANALYTICS.monthlyGrowth}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(41,37,31,0.1)" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#665D52' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#665D52' }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="discovery" name="Heritage Reads (Demo)" stroke="#A64B35" strokeWidth={2} />
                  <Line
                    type="monotone"
                    dataKey="customizedOrders"
                    name="Custom Orders (Demo)"
                    stroke="#53634A"
                    strokeWidth={2}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
