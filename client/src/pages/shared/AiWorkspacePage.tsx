import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  FileSearch,
  FileText,
  Send,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import {
  askAiAssistant,
  askRagDocument,
  fetchAiRecommendations,
  fetchAiStatus,
  fetchRagDocuments,
  uploadRagDocument,
  type AiRecommendationItem,
  type AiStatusResponse,
  type RagAnswerResponse,
} from '@/services/ai.service';
import type { UploadedDocumentItem } from '@/types';
import { getApiErrorMessage } from '@/utils/error';

const STARTER_PROMPTS = {
  admin: [
    'Which donations are expiring soon or need urgent review?',
    'Summarize our current pending NGO verifications and requests.',
  ],
  donor: [
    'What resource categories are currently in highest demand?',
    'Summarize the status of my active donations.',
  ],
  ngo: [
    'Which available donations best fit urgent community relief?',
    'What is the status of my recent requests?',
  ],
};

export function AiWorkspacePage() {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [tab, setTab] = useState<'assistant' | 'recommendations' | 'rag'>('assistant');
  const [status, setStatus] = useState<AiStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);

  // Assistant state
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [askingAssistant, setAskingAssistant] = useState(false);

  // Recommendations state
  const [recQuery, setRecQuery] = useState('');
  const [recQuantity, setRecQuantity] = useState('');
  const [recLoading, setRecLoading] = useState(false);
  const [recResult, setRecResult] = useState<{
    summary: string;
    recommendations: AiRecommendationItem[];
  } | null>(null);

  // RAG state
  const [ragDocs, setRagDocs] = useState<UploadedDocumentItem[]>([]);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [ragQuestion, setRagQuestion] = useState('');
  const [ragLoading, setRagLoading] = useState(false);
  const [ragResult, setRagResult] = useState<RagAnswerResponse | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  const loadInitial = useCallback(async () => {
    setStatusLoading(true);
    try {
      const [aiStat, docs] = await Promise.all([fetchAiStatus(), fetchRagDocuments()]);
      setStatus(aiStat);
      setRagDocs(docs);
      if (docs.length > 0) {
        setSelectedDocId((prev) => prev || docs[0]._id);
      }
    } catch (err) {
      addToast({ variant: 'error', title: 'Failed to load AI status', description: getApiErrorMessage(err) });
    } finally {
      setStatusLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  if (!user) return null;

  const handleAssistantSubmit = async (e: React.FormEvent, overrideQuestion?: string) => {
    e.preventDefault();
    const prompt = (overrideQuestion ?? question).trim();
    if (!prompt) return;
    setMessages((prev) => [...prev, { role: 'user', content: prompt }]);
    setQuestion('');
    setAskingAssistant(true);
    try {
      const answer = await askAiAssistant(prompt);
      setMessages((prev) => [...prev, { role: 'assistant', content: answer }]);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'AI request failed');
      addToast({ variant: 'error', title: 'AI Assistant Error', description: msg });
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: `Unable to complete request: ${msg}` },
      ]);
    } finally {
      setAskingAssistant(false);
    }
  };

  const handleRunRecommendations = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecLoading(true);
    try {
      const result = await fetchAiRecommendations({
        query: recQuery.trim() || undefined,
        desiredQuantity: recQuantity ? Number(recQuantity) : undefined,
      });
      setRecResult(result);
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'Recommendations failed',
        description: getApiErrorMessage(err),
      });
    } finally {
      setRecLoading(false);
    }
  };

  const handleRagFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDoc(true);
    try {
      const res = await uploadRagDocument(file);
      setRagDocs((prev) => [res.document, ...prev]);
      setSelectedDocId(res.document._id);
      addToast({
        variant: res.warning ? 'info' : 'success',
        title: 'Document uploaded',
        description: res.warning || `Indexed ${res.chunksIndexed} chunks for Q&A.`,
      });
    } catch (err) {
      addToast({ variant: 'error', title: 'Upload failed', description: getApiErrorMessage(err) });
    } finally {
      setUploadingDoc(false);
      e.target.value = '';
    }
  };

  const handleAskRag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDocId || !ragQuestion.trim()) return;
    setRagLoading(true);
    setRagResult(null);
    try {
      const res = await askRagDocument(selectedDocId, ragQuestion.trim());
      setRagResult(res);
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'Document Q&A failed',
        description: getApiErrorMessage(err),
      });
    } finally {
      setRagLoading(false);
    }
  };

  return (
    <DashboardLayout
      title="AI Intelligence & Document Q&A"
      subtitle="Role-scoped assistant, smart resource matching, and tenant-isolated RAG"
    >
      {/* Configuration Status Banner */}
      {statusLoading ? (
        <Skeleton className="mb-6 h-16 w-full rounded-xl" />
      ) : status && !status.configured ? (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">AI Provider Not Configured</p>
            <p className="mt-0.5 text-xs text-amber-800">{status.message}</p>
          </div>
        </div>
      ) : status ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-xs text-emerald-900">
          <span className="flex items-center gap-2 font-medium">
            <Sparkles className="h-4 w-4 text-emerald-600" />
            Connected to {status.provider.toUpperCase()} ({status.model})
          </span>
          <Badge variant="slate">
            Vector Store: {status.pineconeConfigured ? 'Pinecone + MongoDB' : 'MongoDB Tenant Store'}
          </Badge>
        </div>
      ) : null}

      {/* Tabs */}
      <div className="mb-6 flex flex-wrap gap-2">
        <Button
          variant={tab === 'assistant' ? 'default' : 'outline'}
          onClick={() => setTab('assistant')}
        >
          <Bot className="h-4 w-4" />
          Role AI Assistant
        </Button>
        <Button
          variant={tab === 'recommendations' ? 'default' : 'outline'}
          onClick={() => setTab('recommendations')}
        >
          <Sparkles className="h-4 w-4" />
          Smart Recommendations
        </Button>
        <Button
          variant={tab === 'rag' ? 'default' : 'outline'}
          onClick={() => setTab('rag')}
        >
          <FileSearch className="h-4 w-4" />
          Document Q&A (RAG)
        </Button>
      </div>

      {tab === 'assistant' ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bot className="h-5 w-5 text-emerald-600" />
              {user.role.toUpperCase()} AI Assistant
            </CardTitle>
            <CardDescription>
              Ask questions grounded strictly in your role-permitted DonateX records
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {STARTER_PROMPTS[user.role].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={(e) => void handleAssistantSubmit(e, prompt)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-navy-900 transition-colors hover:border-emerald-300 hover:bg-emerald-50"
                >
                  {prompt}
                </button>
              ))}
            </div>

            <div className="min-h-[220px] space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              {messages.length === 0 ? (
                <EmptyState
                  icon={Bot}
                  title="Ask the DonateX AI Assistant"
                  description="Select a quick prompt above or type your own question about donations, allocations, or workflows."
                />
              ) : (
                messages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl p-3.5 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'ml-auto max-w-2xl bg-navy-900 text-white'
                        : 'mr-auto max-w-2xl border border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    {msg.content}
                  </div>
                ))
              )}
              {askingAssistant ? <Skeleton className="h-16 w-3/4 rounded-xl" /> : null}
            </div>

            <form onSubmit={handleAssistantSubmit} className="flex gap-2">
              <Input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask a question about your DonateX operations..."
                disabled={askingAssistant}
                minLength={3}
                required
              />
              <Button type="submit" variant="emerald" disabled={askingAssistant}>
                <Send className="h-4 w-4" />
                Ask
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : tab === 'recommendations' ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-emerald-600" />
              {user.role === 'ngo'
                ? 'AI Donation Matching for NGOs'
                : user.role === 'donor'
                  ? 'Donor Impact & Demand Suggestions'
                  : 'Admin Workflow & Expiry Prioritization'}
            </CardTitle>
            <CardDescription>
              Intelligent matching powered by real MongoDB inventory, demand, and expiry dates
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <form onSubmit={handleRunRecommendations} className="grid gap-3 sm:grid-cols-3">
              <Input
                value={recQuery}
                onChange={(e) => setRecQuery(e.target.value)}
                placeholder={
                  user.role === 'ngo'
                    ? 'Need query (e.g. food kits, blankets)'
                    : 'Focus area (optional)'
                }
                className="sm:col-span-2"
              />
              {user.role === 'ngo' ? (
                <Input
                  type="number"
                  min={1}
                  value={recQuantity}
                  onChange={(e) => setRecQuantity(e.target.value)}
                  placeholder="Desired quantity (optional)"
                />
              ) : null}
              <Button type="submit" variant="emerald" disabled={recLoading}>
                <Sparkles className="h-4 w-4" />
                {recLoading ? 'Analyzing...' : 'Generate Recommendations'}
              </Button>
            </form>

            {recLoading ? (
              <Skeleton className="h-44 w-full rounded-xl" />
            ) : !recResult ? (
              <EmptyState
                icon={Sparkles}
                title="Ready to analyze platform data"
                description="Click Generate Recommendations to receive tailored, reason-backed matches."
              />
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 text-sm leading-relaxed text-navy-900 whitespace-pre-wrap">
                  {recResult.summary}
                </div>

                {recResult.recommendations.length > 0 ? (
                  <div className="grid gap-3 md:grid-cols-2">
                    {recResult.recommendations.map((rec) => (
                      <div
                        key={rec.id}
                        className="rounded-xl border border-slate-200 bg-white p-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold text-navy-900">{rec.title}</p>
                          <Badge variant="slate">{rec.category}</Badge>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-600">{rec.reason}</p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <FileSearch className="h-5 w-5 text-emerald-600" />
                Document Question Answering (RAG)
              </CardTitle>
              <CardDescription>
                Query your authorized PDF or text attachments with tenant-isolated retrieval
              </CardDescription>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50">
              <UploadCloud className="h-4 w-4 text-emerald-600" />
              {uploadingDoc ? 'Uploading...' : 'Upload PDF / TXT'}
              <input
                type="file"
                accept=".pdf,.txt,application/pdf,text/plain"
                className="hidden"
                disabled={uploadingDoc}
                onChange={handleRagFileUpload}
              />
            </label>
          </CardHeader>

          <CardContent className="space-y-5">
            {ragDocs.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="No readable documents available"
                description="Upload a PDF or TXT attachment above (or an NGO verification PDF) to ask questions."
              />
            ) : (
              <>
                <form onSubmit={handleAskRag} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="rag-doc">Authorized Document</Label>
                    <Select
                      id="rag-doc"
                      value={selectedDocId}
                      onChange={(e) => setSelectedDocId(e.target.value)}
                    >
                      {ragDocs.map((doc) => (
                        <option key={doc._id} value={doc._id}>
                          {doc.originalName} ({doc.purpose})
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="rag-q">Question about this document</Label>
                    <Textarea
                      id="rag-q"
                      value={ragQuestion}
                      onChange={(e) => setRagQuestion(e.target.value)}
                      placeholder="e.g., What is the registration validity date or compliance condition?"
                      minLength={3}
                      required
                    />
                  </div>

                  <Button type="submit" variant="emerald" disabled={ragLoading}>
                    <FileSearch className="h-4 w-4" />
                    {ragLoading ? 'Retrieving & Answering...' : 'Ask Document'}
                  </Button>
                </form>

                {ragLoading ? <Skeleton className="h-32 w-full rounded-xl" /> : null}

                {ragResult ? (
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                        Grounded Answer ({ragResult.documentName})
                      </p>
                      <Badge variant="slate">Backend: {ragResult.vectorBackend}</Badge>
                    </div>
                    <p className="text-sm leading-relaxed text-navy-900 whitespace-pre-wrap">
                      {ragResult.answer}
                    </p>
                    {ragResult.citations.length > 0 ? (
                      <div className="space-y-1.5 border-t border-slate-200 pt-3">
                        <p className="text-xs font-semibold text-slate-500">Retrieved Excerpts</p>
                        {ragResult.citations.map((cit) => (
                          <p
                            key={cit.chunkIndex}
                            className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-600"
                          >
                            #{cit.chunkIndex + 1} (score {cit.score}): {cit.excerpt}...
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>
      )}
    </DashboardLayout>
  );
}
