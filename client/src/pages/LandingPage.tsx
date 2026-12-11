import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BellRing,
  BookOpen,
  Building2,
  CheckCircle2,
  Heart,
  Lock,
  Package,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Truck,
  Users,
  Utensils,
  Laptop,
  Shirt,
} from 'lucide-react';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getDashboardPathForRole, useAuth } from '@/context/AuthContext';
import { fetchApiHealth } from '@/services/api';
import type { HealthResponse } from '@/types';

const ROLE_CARDS = [
  {
    title: 'Donors',
    subtitle: 'Individuals & Organizations',
    icon: Heart,
    accent: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    description:
      'List surplus food, clothes, medical supplies, books, or electronics with pickup details, expiry dates, and real-time allocation visibility.',
    capabilities: [
      'Create donations with image uploads',
      'Track 9-stage distribution lifecycle',
      'Receive real-time NGO allocation alerts',
    ],
  },
  {
    title: 'Verified NGOs',
    subtitle: 'Receivers & Relief Partners',
    icon: Building2,
    accent: 'bg-navy-900/5 text-navy-900 border-slate-200',
    description:
      'Submit verification documents, browse approved resources, request exact quantities, and update collection and field distribution status.',
    capabilities: [
      'Search & filter available resources',
      'Prevent duplicate quantity requests',
      'Maintain transparent distribution logs',
    ],
  },
  {
    title: 'Platform Admins',
    subtitle: 'Governance & Audit Control',
    icon: ShieldCheck,
    accent: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    description:
      'Verify NGO registrations, approve incoming donations, oversee allocations, inspect audit trails, and monitor platform-wide analytics.',
    capabilities: [
      'Verify NGO documents & compliance',
      'Approve or reject resource requests',
      'Full MongoDB-backed audit & analytics',
    ],
  },
];

const LIFECYCLE_STEPS = [
  'Pending',
  'Approved',
  'Available',
  'Requested',
  'Allocated',
  'Ready for Collection',
  'Collected',
  'Distributed',
];

const CATEGORIES = [
  { name: 'Food & Nutrition', icon: Utensils, note: 'Expiry-tracked perishables & staples' },
  { name: 'Clothing & Apparel', icon: Shirt, note: 'Seasonal & essential garments' },
  { name: 'Books & Education', icon: BookOpen, note: 'Textbooks, stationery & kits' },
  { name: 'Medical Supplies', icon: Stethoscope, note: 'First-aid, kits & clinical essentials' },
  { name: 'Electronics', icon: Laptop, note: 'Devices for learning & operations' },
  { name: 'Other Essentials', icon: Package, note: 'Shelter, hygiene & relief items' },
];

const ARCHITECTURE_PILLARS = [
  {
    title: 'Zero-Trust RBAC & Security',
    description:
      'HttpOnly JWT cookies, bcrypt hashing, strict Zod validation, Helmet headers, rate limiting, and backend-enforced tenant isolation.',
    icon: Lock,
  },
  {
    title: 'AI Matching & RAG Insights',
    description:
      'Smart category suggestions, expiry prioritization, donor-to-NGO matching, and tenant-scoped document Q&A via Pinecone RAG.',
    icon: Sparkles,
  },
  {
    title: 'Real-Time Socket.io Sync',
    description:
      'Authenticated WebSocket channels deliver instant approval, allocation, and collection notifications without page reloads.',
    icon: BellRing,
  },
  {
    title: 'End-to-End Distribution Audit',
    description:
      'Every quantity deduction, status transition, and administrative approval is persisted in MongoDB with immutable audit records.',
    icon: Truck,
  },
];

export function LandingPage() {
  const { user } = useAuth();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthState, setHealthState] = useState<'checking' | 'online' | 'offline'>('checking');

  useEffect(() => {
    let active = true;
    fetchApiHealth()
      .then((res) => {
        if (active) {
          setHealth(res);
          setHealthState('online');
        }
      })
      .catch(() => {
        if (active) {
          setHealthState('offline');
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="focus:outline-none">
            <BrandLogo />
          </Link>

          <nav className="hidden items-center gap-8 text-sm font-medium text-slate-600 md:flex">
            <a href="#roles" className="transition-colors hover:text-navy-900">
              Roles
            </a>
            <a href="#lifecycle" className="transition-colors hover:text-navy-900">
              Lifecycle
            </a>
            <a href="#categories" className="transition-colors hover:text-navy-900">
              Categories
            </a>
            <a href="#architecture" className="transition-colors hover:text-navy-900">
              Security & AI
            </a>
          </nav>

          <div className="flex items-center gap-3">
            {user ? (
              <Link to={getDashboardPathForRole(user.role)}>
                <Button variant="emerald" size="sm">
                  Go to Dashboard
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/login">
                  <Button variant="ghost" size="sm">
                    Sign In
                  </Button>
                </Link>
                <Link to="/register">
                  <Button variant="emerald" size="sm">
                    Get Started
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-navy-900 text-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="mb-6 flex flex-wrap items-center gap-3">
                <Badge className="border border-emerald-400/30 bg-emerald-500/15 text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Enterprise-Grade Resource Governance
                </Badge>

                <span
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-slate-200"
                  aria-live="polite"
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      healthState === 'online'
                        ? 'bg-emerald-400'
                        : healthState === 'checking'
                          ? 'bg-amber-400 animate-pulse'
                          : 'bg-slate-400'
                    }`}
                  />
                  {healthState === 'online' && health
                    ? `API Online (${health.environment})`
                    : healthState === 'checking'
                      ? 'Checking API status...'
                      : 'API Standby'}
                </span>
              </div>

              <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl lg:leading-[1.12]">
                Coordinate Resource Donations from{' '}
                <span className="text-emerald-400">Listing to Last-Mile Distribution</span>
              </h1>

              <p className="mt-6 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
                DonateX connects verified donors, vetted NGOs, and platform administrators on one
                auditable MERN platform—eliminating duplicate allocations, tracking expiry dates,
                and accelerating relief delivery with real-time updates and AI intelligence.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link to="/register?role=donor">
                  <Button variant="emerald" size="lg">
                    Donate Resources
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link to="/register?role=ngo">
                  <Button
                    variant="outline"
                    size="lg"
                    className="border-white/25 bg-white/5 text-white hover:bg-white/10 hover:text-white"
                  >
                    Register as NGO
                  </Button>
                </Link>
              </div>

              <div className="mt-10 grid grid-cols-3 gap-6 border-t border-white/10 pt-8">
                <div>
                  <p className="text-sm font-semibold text-white">3 Isolated Roles</p>
                  <p className="mt-1 text-xs text-slate-400">Admin, Donor & NGO RBAC</p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">9 Tracked States</p>
                  <p className="mt-1 text-xs text-slate-400">Full custody audit trail</p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">OWASP Hardened</p>
                  <p className="mt-1 text-xs text-slate-400">HttpOnly JWT & Zod validation</p>
                </div>
              </div>
            </div>

            {/* Clean Architectural Workflow Preview Panel */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-white/10 bg-navy-800/90 p-6 shadow-2xl">
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <div className="flex items-center gap-2.5">
                    <Activity className="h-5 w-5 text-emerald-400" />
                    <span className="text-sm font-semibold text-white">
                      Platform Operational Workflow
                    </span>
                  </div>
                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-300">
                    Live Architecture
                  </span>
                </div>

                <div className="mt-5 space-y-4">
                  {[
                    {
                      step: '01',
                      title: 'Donor Submits Resource',
                      detail: 'Category, quantity, condition, expiry & pickup location validated.',
                    },
                    {
                      step: '02',
                      title: 'Admin Review & Approval',
                      detail: 'Quality gate moves approved stock to Available inventory.',
                    },
                    {
                      step: '03',
                      title: 'Verified NGO Requests Stock',
                      detail: 'Atomic quantity reservation prevents duplicate allocation.',
                    },
                    {
                      step: '04',
                      title: 'Collection & Distribution Proof',
                      detail: 'Real-time Socket.io alerts & immutable MongoDB audit log.',
                    },
                  ].map((item) => (
                    <div
                      key={item.step}
                      className="flex items-start gap-3.5 rounded-xl border border-white/10 bg-navy-900/70 p-3.5"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-xs font-bold text-white">
                        {item.step}
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-white">{item.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-300">
                          {item.detail}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Role-Based Portals */}
      <section id="roles" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <Badge variant="emerald">Role-Based Access Control</Badge>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-navy-900">
            Dedicated Workspaces for Every Stakeholder
          </h2>
          <p className="mt-3 text-base text-slate-600">
            Strict backend authorization ensures donors, NGOs, and administrators only access
            workflows and tenant records permitted for their verified role.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {ROLE_CARDS.map((role) => {
            const Icon = role.icon;
            return (
              <Card
                key={role.title}
                className="flex flex-col justify-between transition-shadow duration-200 hover:shadow-md"
              >
                <CardHeader>
                  <div className="mb-3 flex items-center justify-between">
                    <div
                      className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border ${role.accent}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="text-xs font-medium text-slate-500">{role.subtitle}</span>
                  </div>
                  <CardTitle>{role.title}</CardTitle>
                  <CardDescription className="pt-1.5 leading-relaxed">
                    {role.description}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2.5 border-t border-slate-100 pt-4">
                    {role.capabilities.map((cap) => (
                      <li key={cap} className="flex items-start gap-2 text-sm text-slate-700">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        <span>{cap}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Donation Lifecycle */}
      <section id="lifecycle" className="border-y border-slate-200 bg-white py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <Badge variant="slate">Transparent Custody</Badge>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-navy-900">
                Complete 9-Stage Donation Lifecycle
              </h2>
              <p className="mt-2 text-base text-slate-600">
                Every donation transitions through validated server-side state gates—plus an
                auditable Rejected path when compliance checks fail.
              </p>
            </div>
            <Badge variant="destructive" className="w-fit">
              Exception Gate: Rejected (with Admin Reason)
            </Badge>
          </div>

          <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {LIFECYCLE_STEPS.map((status, index) => (
              <div
                key={status}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4"
              >
                <span className="text-xs font-semibold text-emerald-700">
                  Stage {String(index + 1).padStart(2, '0')}
                </span>
                <p className="mt-3 text-sm font-semibold text-navy-900">{status}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Categories */}
      <section id="categories" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <Badge variant="emerald">Supported Resources</Badge>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-navy-900">
            Structured Inventory Across 6 Core Categories
          </h2>
          <p className="mt-2 text-base text-slate-600">
            Category rules enforce expiry tracking for perishables and condition grading across
            every listed resource.
          </p>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CATEGORIES.map((category) => {
            const Icon = category.icon;
            return (
              <Card key={category.name} className="transition-colors hover:border-emerald-300">
                <CardContent className="flex items-start gap-4 p-5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-navy-900 text-white">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-navy-900">{category.name}</h3>
                    <p className="mt-1 text-sm text-slate-600">{category.note}</p>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Security & AI Architecture */}
      <section id="architecture" className="bg-navy-900 py-20 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <Badge className="border border-emerald-400/30 bg-emerald-500/15 text-emerald-300">
              Security, Real-Time & AI
            </Badge>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-white">
              Engineered for Accountability & Production Reliability
            </h2>
            <p className="mt-2 text-base text-slate-300">
              Built with OWASP Top 10 safeguards, authenticated WebSockets, and AI-assisted
              allocation intelligence.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2">
            {ARCHITECTURE_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="rounded-xl border border-white/10 bg-navy-800/80 p-6"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-600/20 text-emerald-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-white">{pillar.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">
                    {pillar.description}
                  </p>
                </div>
              );
            })}
          </div>

          {/* CTA Banner */}
          <div className="mt-14 flex flex-col items-start justify-between gap-6 rounded-2xl border border-emerald-500/30 bg-emerald-600/15 p-8 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-xl font-bold text-white">
                Ready to streamline community resource distribution?
              </h3>
              <p className="mt-1 text-sm text-slate-200">
                Create a Donor or NGO account to access your dedicated workspace.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link to="/register">
                <Button variant="emerald" size="lg">
                  Create Account
                  <Users className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/login">
                <Button
                  variant="outline"
                  size="lg"
                  className="border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white"
                >
                  Sign In
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-10">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <BrandLogo />
          <p className="text-sm text-slate-500">
            DonateX – Smart Resource Donation & Distribution Management Platform
          </p>
          <div className="flex items-center gap-6 text-sm text-slate-600">
            <Link to="/login" className="hover:text-navy-900">
              Sign In
            </Link>
            <Link to="/register" className="hover:text-navy-900">
              Register
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
