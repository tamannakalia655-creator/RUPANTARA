import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  LifeBuoy,
  Search,
  Send,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { SupportTicket } from '../types';

interface FaqItem {
  id: string;
  topic: string;
  question: string;
  answer: string;
}

const FAQ_TOPICS = [
  'All Topics',
  'Using Rupantara',
  'Ordering & Delivery',
  'Customization & Deadlines',
  'Working with Artisans',
  'KalaMorph AI Studio',
  'Kala Passport',
  'CraftLoop',
  'SAATHI & Craft Trends',
  'Student Collection',
  'Artisan Portal',
  'Accounts & Privacy',
  'Technical Help',
] as const;

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'faq-1',
    topic: 'Using Rupantara',
    question: 'What is RUPANTARA and why is it focused on Mayurbhanj right now?',
    answer:
      'RUPANTARA connects Mayurbhanj, Odisha’s traditional crafts — including Sabai Grass (Gohaldihi), Dhokra Metal (Kuliana & Kudiakhunta), Stone Carving (Kesana & Khiching), Terracotta, Tassar Textiles, and Mayurbhanj Chhau folk art (Baripada) — with contemporary buyers, AI-assisted design ideation, and campus student creators. Focusing deeply on Mayurbhanj first ensures verified local provenance while keeping our architecture ready for Odisha-wide expansion.',
  },
  {
    id: 'faq-2',
    topic: 'Ordering & Delivery',
    question: 'How do orders, stock updates, and cancellations work?',
    answer:
      'Add any artisan or Student Collection product to your bag and complete checkout through your Buyer account. Orders move transparently from Placed → Accepted → Crafting → Shipped → Delivered. Buyers can cancel an order directly from Buyer Dashboard → My Orders while it is still Placed or Accepted, which automatically restores stock and notifies the artisan.',
  },
  {
    id: 'faq-3',
    topic: 'Customization & Deadlines',
    question: 'How do AI customization requests and production deadlines work?',
    answer:
      'After creating a photorealistic design concept in Customize Studio or KALA-MORPH, click "Send Production Request to Artisan". You choose the specific Mayurbhanj artisan studio, fill in materials, colours, size, budget, and your preferred completion date. The request goes ONLY to the selected artisan, who must confirm feasibility and commit a realistic completion date and price. If the artisan proposes a revised date or price, the request enters "Awaiting Buyer Approval" so you can review and approve before production begins.',
  },
  {
    id: 'faq-4',
    topic: 'Working with Artisans',
    question: 'Can I choose which Mayurbhanj artisan studio crafts my custom design?',
    answer:
      'Yes. In the customization submission modal you can compare available Mayurbhanj artisan studios — including their village cluster, craft specialization, availability status (Available / Busy), and typical turnaround time — and route your request strictly to your chosen studio.',
  },
  {
    id: 'faq-5',
    topic: 'KalaMorph AI Studio',
    question: 'Why does KalaMorph show a design brief and photorealistic image separately?',
    answer:
      'KalaMorph uses a two-step architecture: first our language model understands your Mayurbhanj craft brief and prepares a detailed photorealistic photography prompt; second, Cloudflare Workers AI generates the actual visual image. We never pretend an image was generated if the image service is busy or rate-limited — if an image call fails, you will see a clear error message and a retry option.',
  },
  {
    id: 'faq-6',
    topic: 'Kala Passport',
    question: 'When is a verified Kala Passport issued, and can AI designs get one?',
    answer:
      'A verified Kala Passport with a scannable QR code can ONLY be issued by the artisan AFTER the actual physical handcrafted product has been completed and verified (a Delivered order or a Completed customization request). RUPANTARA strictly prohibits issuing verified Kala Passports for unmade AI concepts or digital drafts.',
  },
  {
    id: 'faq-7',
    topic: 'CraftLoop',
    question: 'What is CraftLoop and how can I share a sustainable reuse project?',
    answer:
      'CraftLoop is RUPANTARA’s circular sustainability workspace. Both buyers and artisans can ask our AI assistant how to upcycle leftover Sabai strands, handloom offcuts, terracotta shards, or brass scraps, and signed-in members can upload their own community reuse projects with photographs and step-by-step instructions.',
  },
  {
    id: 'faq-7b',
    topic: 'SAATHI & Craft Trends',
    question: 'Can SAATHI tell me which Mayurbhanj crafts and products are trending right now?',
    answer:
      'Yes. CraftPulse trend insights are integrated directly inside SAATHI. You can ask SAATHI about popular Mayurbhanj crafts, trending products, frequently viewed items, top customer searches, and recent customization preferences grounded in real platform data.',
  },
  {
    id: 'faq-9',
    topic: 'Student Collection',
    question: 'How does the 0% commission Rupantara Campus Collective work?',
    answer:
      'College students in Mayurbhanj can create a Student Creator account from the Sign Up page, publish handmade creations, and keep 100% of their listed price with ₹0 listing fees and 0% platform commission.',
  },
  {
    id: 'faq-10',
    topic: 'Artisan Portal',
    question: 'How do artisans access the Artisan Workspace?',
    answer:
      'Artisan accounts are onboarded and verified through RUPANTARA Admin to protect craft authenticity. Once provisioned, artisans sign in through the standard Sign In page and are automatically routed to their dedicated Artisan Workspace — complete with My Products, Customization Requests & Deadlines, Orders, Notifications, Artisan Voice AI, CraftLoop, Kala Passport issuance, Studio Profile, and SAATHI in Artisan Mode.',
  },
  {
    id: 'faq-11',
    topic: 'Accounts & Privacy',
    question: 'How does RUPANTARA protect my account and role access?',
    answer:
      'All accounts use a single unified Sign In screen. Your role (Buyer, Artisan, Student Creator, or Admin) is verified strictly on the server, authentication tokens stay in memory, and every private workspace route enforces strict role and ownership verification.',
  },
  {
    id: 'faq-12',
    topic: 'Technical Help',
    question: 'What should I do if image generation, audio transcription, or an order page encounters an error?',
    answer:
      'First check your internet connection and retry the action. If an AI image service reports a free-tier rate limit, you can retry shortly or still save and send your detailed design brief to an artisan. For persistent bugs, use the Report a Technical Problem form below so the Admin team can investigate and respond.',
  },
];

const TICKET_CATEGORIES: SupportTicket['category'][] = [
  'General Help',
  'Order & Delivery',
  'Customization & Deadlines',
  'Kala Passport',
  'Artisan Workspace',
  'Technical Problem',
];

export function HelpCentrePage() {
  const { user, mySupportTickets, apiFetch, refreshBuyerData, showToast } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTopic, setSelectedTopic] = useState<string>('All Topics');
  const [openFaqId, setOpenFaqId] = useState<string | null>('faq-3');

  // Support / Technical Report form state
  const [name, setName] = useState(user?.fullName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [category, setCategory] = useState<SupportTicket['category']>('General Help');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedTicket, setSubmittedTicket] = useState<SupportTicket | null>(null);

  const filteredFaqs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      const topicOk = selectedTopic === 'All Topics' || item.topic === selectedTopic;
      if (!topicOk) return false;
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q) ||
        item.topic.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, selectedTopic]);

  async function handleSubmitTicket(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ticket: SupportTicket }>('/api/support-tickets', {
        method: 'POST',
        body: JSON.stringify({
          name: name || user?.fullName,
          email: email || user?.email,
          category,
          subject,
          message,
        }),
      });
      setSubmittedTicket(res.ticket);
      setSubject('');
      setMessage('');
      showToast(`Support ticket ${res.ticket.ticketNumber} submitted.`);
      if (user) {
        await refreshBuyerData();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit support request.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
      {/* Header */}
      <section className="bg-[#163026] text-[#F8F7F4] p-8 sm:p-12 border border-[#C8A253]/25 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs uppercase tracking-[0.22em] text-[#C8A253] font-semibold">
              RUPANTARA Support &amp; Documentation
            </p>
            <h1 className="font-serif text-4xl sm:text-5xl text-[#F8F7F4]">Help Centre</h1>
            <p className="text-sm text-[#D7E0DB] leading-relaxed">
              Clear answers for Mayurbhanj buyers, artisans, and student creators — covering orders, customization deadlines, KalaMorph AI, Kala Passport QR verification, and technical support.
            </p>
          </div>
          {user && (
            <Link
              to={
                user.role === 'ARTISAN'
                  ? '/dashboard/artisan'
                  : user.role === 'ADMIN'
                    ? '/dashboard/admin'
                    : user.role === 'STUDENT'
                      ? '/dashboard/student'
                      : '/dashboard/buyer'
              }
              className="px-4 py-2.5 bg-[#C8A253] text-[#163026] text-xs font-semibold hover:bg-[#D7B56A] transition-colors"
            >
              Return to My Workspace
            </Link>
          )}
        </div>

        {/* Search bar */}
        <div className="relative max-w-xl">
          <Search className="w-4 h-4 text-[#9BB0A6] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search FAQs (e.g. deadline, Kala Passport, 0% commission, CraftLoop, cancel order)..."
            className="w-full pl-10 pr-4 py-3 bg-[#1B3B2F] border border-[#C8A253]/35 text-sm text-[#F8F7F4] placeholder:text-[#9BB0A6] focus:outline-none focus:border-[#C8A253]"
          />
        </div>
      </section>

      {/* Topic Filter Bar */}
      <section className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {FAQ_TOPICS.map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={() => setSelectedTopic(topic)}
              className={`px-3 py-1.5 text-xs font-medium border transition-colors ${
                selectedTopic === topic
                  ? 'bg-[#1B3B2F] text-[#F8F7F4] border-[#1B3B2F]'
                  : 'bg-[#FFFFFF] text-[#58635D] border-[#1B3B2F]/15 hover:border-[#1B3B2F]/40'
              }`}
            >
              {topic}
            </button>
          ))}
        </div>

        {/* FAQ Accordion */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl text-[#1C2420] flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-[#B85A3F]" />
                Frequently Asked Questions ({filteredFaqs.length})
              </h2>
            </div>

            {filteredFaqs.length === 0 ? (
              <div className="bg-[#FFFFFF] border border-[#1B3B2F]/14 p-8 text-center space-y-2">
                <p className="text-sm text-[#1C2420] font-medium">No matching help articles found.</p>
                <p className="text-xs text-[#58635D]">
                  Try clearing your search or submit a direct support ticket using the form alongside.
                </p>
              </div>
            ) : (
              filteredFaqs.map((faq) => {
                const isOpen = openFaqId === faq.id;
                return (
                  <div
                    key={faq.id}
                    className="bg-[#FFFFFF] border border-[#1B3B2F]/14 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                      className="w-full px-5 py-4 text-left flex items-start justify-between gap-4 hover:bg-[#F8F7F4] transition-colors"
                    >
                      <div className="space-y-1">
                        <span className="text-[11px] uppercase tracking-wider text-[#B85A3F] font-semibold">
                          {faq.topic}
                        </span>
                        <h3 className="text-sm sm:text-base font-medium text-[#1C2420]">
                          {faq.question}
                        </h3>
                      </div>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-[#58635D] shrink-0 mt-1" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[#58635D] shrink-0 mt-1" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-5 pt-1 text-sm text-[#58635D] leading-relaxed border-t border-[#1B3B2F]/10 bg-[#FAF9F6]">
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Contact Support & Report Technical Problem Form */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-[#FFFFFF] border border-[#1B3B2F]/14 p-6 sm:p-7 space-y-5">
              <div className="space-y-1.5">
                <p className="text-xs uppercase tracking-[0.18em] text-[#B85A3F] font-semibold flex items-center gap-1.5">
                  <LifeBuoy className="w-3.5 h-3.5" />
                  Direct In-Platform Support
                </p>
                <h2 className="font-serif text-2xl text-[#1C2420]">
                  Contact Support or Report an Issue
                </h2>
                <p className="text-xs text-[#58635D] leading-relaxed">
                  Every ticket is saved directly to RUPANTARA’s Admin Support queue so our team can review and reply inside your account.
                </p>
              </div>

              {submittedTicket && (
                <div className="p-4 bg-[#1B3B2F]/8 border border-[#1B3B2F]/25 space-y-1.5 text-xs">
                  <p className="font-semibold text-[#1B3B2F] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Ticket {submittedTicket.ticketNumber} Received
                  </p>
                  <p className="text-[#58635D]">
                    Category: <strong>{submittedTicket.category}</strong> · Status:{' '}
                    <strong>{submittedTicket.status}</strong>. An administrator will review and respond directly in your support tracker.
                  </p>
                </div>
              )}

              <form onSubmit={handleSubmitTicket} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#1C2420]">Your Name *</span>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Full name"
                      className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm focus:outline-none focus:border-[#1B3B2F]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#1C2420]">Email Address *</span>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm focus:outline-none focus:border-[#1B3B2F]"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#1C2420]">Support Category</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SupportTicket['category'])}
                    className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm focus:outline-none focus:border-[#1B3B2F]"
                  >
                    {TICKET_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#1C2420]">Subject *</span>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Brief summary of your question or technical issue"
                    className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm focus:outline-none focus:border-[#1B3B2F]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#1C2420]">Details *</span>
                  <textarea
                    required
                    minLength={8}
                    rows={4}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Include order/request number or steps to reproduce any technical problem..."
                    className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm focus:outline-none focus:border-[#1B3B2F]"
                  />
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 bg-[#1B3B2F] text-[#F8F7F4] text-sm font-medium hover:bg-[#132A21] disabled:opacity-50 transition-colors"
                >
                  {category === 'Technical Problem' ? (
                    <Wrench className="w-4 h-4 text-[#C8A253]" />
                  ) : (
                    <Send className="w-4 h-4 text-[#C8A253]" />
                  )}
                  {submitting ? 'Submitting Ticket...' : 'Submit Support Request'}
                </button>
              </form>

              <p className="text-[11px] text-[#58635D] flex items-start gap-1.5 pt-2 border-t border-[#1B3B2F]/10">
                <ShieldCheck className="w-3.5 h-3.5 text-[#1B3B2F] shrink-0 mt-0.5" />
                <span>
                  All support is handled transparently through in-platform tickets — no external unverified phone numbers or third-party links.
                </span>
              </p>
            </div>

            {/* Signed-in user's submitted tickets */}
            {user && mySupportTickets.length > 0 && (
              <div className="bg-[#FFFFFF] border border-[#1B3B2F]/14 p-5 space-y-3">
                <h3 className="font-serif text-xl text-[#1C2420]">
                  My Submitted Tickets ({mySupportTickets.length})
                </h3>
                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {mySupportTickets.map((t) => (
                    <div
                      key={t.id}
                      className="p-3.5 bg-[#F8F7F4] border border-[#1B3B2F]/12 space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#1B3B2F]">
                          {t.ticketNumber}
                        </span>
                        <span
                          className={`px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            t.status === 'RESOLVED'
                              ? 'bg-[#1B3B2F] text-[#F8F7F4]'
                              : t.status === 'IN_REVIEW'
                                ? 'bg-[#C8A253]/25 text-[#1C2420]'
                                : 'bg-[#B85A3F]/15 text-[#97462F]'
                          }`}
                        >
                          {t.status}
                        </span>
                      </div>
                      <p className="font-medium text-[#1C2420]">{t.subject}</p>
                      <p className="text-[#58635D]">{t.category}</p>
                      {t.adminResponse && (
                        <div className="p-2.5 bg-[#FFFFFF] border-l-2 border-[#1B3B2F] text-[#1C2420]">
                          <strong className="text-[#1B3B2F]">Admin Reply:</strong> {t.adminResponse}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
