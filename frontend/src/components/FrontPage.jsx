import { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import {
  ArrowRight, Code2, Rocket, Users, X, ShieldCheck, Sparkles,
  Building2, GraduationCap, Briefcase, Search, Layers, GitBranch,
  BadgeCheck, Quote, CheckCircle2,
} from 'lucide-react';
import { Brand } from './brand';
import { ThemeToggle } from './theme-toggle';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card';
import { Alert, AlertDescription } from './ui/alert';
import { Skeleton } from './ui/skeleton';
import { BACKEND_URL } from "../lib/backend";

const FrontPage = () => {
  const [data, setdata] = useState([]);
  // Loading placeholder for the social-proof stats: the counts arrive from
  // /en/count after first paint, so render shimmer skeletons until the
  // fetch settles instead of bare dashes that read as broken (#209).
  const [countsLoading, setCountsLoading] = useState(true);
  const location = useLocation();
  const [showExpired, setShowExpired] = useState(
    Boolean(location.state && location.state.sessionExpired)
  );
  const getdata = async () => {
    try {
      const response = await axios.get(`${BACKEND_URL}/en/count`);
      const counts = response.data;
      if (
        Array.isArray(counts) &&
        counts.length === 3 &&
        counts.every((n) => Number.isFinite(n) && n >= 0)
      ) {
        setdata(counts);
      } else {
        setdata([]);
      }
    } catch (error) {
      setdata([]);
    } finally {
      setCountsLoading(false);
    }
  };
  useEffect(() => {
    getdata();
  }, []);
  const navigate = useNavigate();

  const stats = [
    { label: 'Individuals Registered', value: data[0] ?? '—' },
    { label: 'Organizations Registered', value: data[1] ?? '—' },
    { label: 'Recruiters Registered', value: data[2] ?? '—' },
  ];

  const features = [
    {
      icon: Code2,
      title: 'Showcase real projects',
      description: 'Upload repos, docs and demos. Every project tells the story of what you can actually build.',
    },
    {
      icon: Sparkles,
      title: 'AI-explained code',
      description: 'Gemini walkthroughs inside every repo help reviewers and recruiters grasp your work in minutes.',
    },
    {
      icon: Users,
      title: 'Team collaboration',
      description: 'Build with teammates, track contributions, and ship together from concept to completion.',
    },
    {
      icon: ShieldCheck,
      title: 'College-verified talent',
      description: 'Institutions vouch for student work, so profiles carry trust that resumes can’t fake.',
    },
    {
      icon: Search,
      title: 'Recruiter discovery',
      description: 'Filter by skill, domain and institute to find proven builders — not keyword-stuffed resumes.',
    },
    {
      icon: GitBranch,
      title: 'File explorer & history',
      description: 'Browse code, preview files and follow project evolution with structured version views.',
    },
  ];

  const steps = [
    { icon: Rocket, step: 'Step 1', title: 'Create your account', text: 'Sign up as a student, college or recruiter in under a minute.' },
    { icon: Layers, step: 'Step 2', title: 'Upload & collaborate', text: 'Push projects, invite teammates and document what you built.' },
    { icon: BadgeCheck, step: 'Step 3', title: 'Get discovered', text: 'Colleges endorse you, recruiters find you, opportunities follow.' },
  ];

  const roles = [
    {
      icon: GraduationCap, title: 'Students', text: 'Turn coursework and side projects into a portfolio that gets you hired.',
      cta: 'Join as student', to: '/signup',
    },
    {
      icon: Building2, title: 'Colleges', text: 'Showcase institutional talent, manage students and boost placements.',
      cta: 'Register college', to: '/college-signup',
    },
    {
      icon: Briefcase, title: 'Recruiters', text: 'Search verified projects and hire engineers with proven skills.',
      cta: 'Hire talent', to: '/hrsignup',
    },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {showExpired && (
        <Alert variant="destructive" className="rounded-none border-x-0 border-t-0">
          <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2">
            <AlertDescription>Your session expired. Please sign in again.</AlertDescription>
            <button
              onClick={() => setShowExpired(false)}
              aria-label="Dismiss"
              className="ml-4 rounded p-1 hover:bg-destructive/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </Alert>
      )}

      {/* sticky glass header */}
      <header className="glass sticky top-0 z-40 border-b border-border/60">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4 sm:px-6">
          <Brand />
          <nav className="hidden items-center gap-1 md:flex" aria-label="Sections">
            <a href="#features" className="rounded-full px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground">Features</a>
            <a href="#how" className="rounded-full px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground">How it works</a>
            <a href="#roles" className="rounded-full px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground">Who it’s for</a>
          </nav>
          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            <Button variant="ghost" size="sm" onClick={() => navigate('/SignIn')} className="rounded-full">
              Sign in
            </Button>
            <Button size="sm" onClick={() => navigate('/wru')} className="rounded-full shadow-lg shadow-indigo-600/25">
              Get started
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* hero */}
        <section className="relative overflow-hidden border-b border-border/60">
          <div
            className="pointer-events-none absolute inset-0"
            aria-hidden
            style={{
              backgroundImage:
                'radial-gradient(800px 320px at 50% -60px, oklch(0.4889 0.2178 277.04 / 0.14), transparent), radial-gradient(600px 280px at 90% 20%, oklch(0.6549 0.1819 275.87 / 0.10), transparent)',
            }}
          />
          <div className="relative mx-auto flex max-w-7xl flex-col items-center px-4 py-16 text-center sm:px-6 sm:py-24">
            <Badge variant="secondary" className="mb-5 rounded-full px-3.5 py-1.5 text-xs font-semibold">
              <Sparkles className="mr-1.5 h-3.5 w-3.5 text-primary" />
              Trusted hiring network for verified projects
            </Badge>
            <h1 className="font-display max-w-4xl text-4xl font-bold leading-[1.05] tracking-tight text-balance sm:text-6xl">
              Talent you can verify.
              <br />
              <span className="text-gradient">Work you can explore.</span>
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Schedio connects students, colleges and recruiters around real projects —
              from concept to completion. Showcase what you built, get endorsed, get hired.
            </p>
            <div className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
              <Button size="lg" onClick={() => navigate('/wru')} className="w-full rounded-full sm:w-auto">
                Create your account
                <ArrowRight className="h-4 w-4" />
              </Button>
              <Button size="lg" variant="outline" onClick={() => navigate('/SignIn')} className="w-full rounded-full sm:w-auto">
                Sign in
              </Button>
            </div>

            {/* social-proof stats */}
            <div className="mt-10 grid w-full max-w-2xl grid-cols-1 gap-3 sm:grid-cols-3">
              {stats.map((s) => (
                <Card key={s.label} className="card-lift rounded-2xl border-border/70 shadow-lg shadow-indigo-600/[0.06]">
                  <CardContent className="p-5 text-center">
                    {countsLoading ? (
                      <Skeleton className="mx-auto h-8 w-16 sm:h-9" aria-label={`${s.label} loading`} />
                    ) : (
                      <p className="font-display text-2xl font-bold sm:text-3xl">{s.value}</p>
                    )}
                    <p className="mt-1 text-xs font-medium text-muted-foreground">{s.label}</p>
                  </CardContent>
                </Card>
              ))}
            </div>

            {/* trust row */}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-medium text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-primary" /> College-verified profiles</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-primary" /> AI code walkthroughs</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-primary" /> Recruiter skill search</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-primary" /> Free to start</span>
            </div>
          </div>
        </section>

        {/* features */}
        <section id="features" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-14 sm:px-6 sm:py-20">
          <div className="mb-10 text-center">
            <Badge variant="secondary" className="mb-3 rounded-full">Features</Badge>
            <h2 className="font-display text-2xl font-bold tracking-tight text-balance sm:text-4xl">
              Everything you need to <span className="text-gradient">ship & get hired</span>
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              Code empowers evolution — where imagination meets achievement.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <Card key={f.title} className="card-lift min-w-0 rounded-2xl border-border/70 shadow-lg shadow-indigo-600/[0.05]">
                <CardHeader>
                  <div className="bg-brand-gradient mb-3 grid h-10 w-10 place-items-center rounded-xl text-white shadow-lg shadow-indigo-600/25">
                    <f.icon className="h-5 w-5" />
                  </div>
                  <CardTitle className="font-display text-base">{f.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription className="leading-relaxed">{f.description}</CardDescription>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* how it works */}
        <section id="how" className="border-y border-border/60 bg-muted/30">
          <div className="mx-auto max-w-7xl scroll-mt-20 px-4 py-14 sm:px-6 sm:py-20">
            <div className="mb-10 text-center">
              <Badge variant="secondary" className="mb-3 rounded-full">How it works</Badge>
              <h2 className="font-display text-2xl font-bold tracking-tight text-balance sm:text-4xl">
                From signup to shortlist in 3 steps
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {steps.map((s, i) => (
                <Card key={s.title} className="card-lift relative rounded-2xl border-border/70">
                  <CardContent className="p-6">
                    <div className="flex items-center justify-between">
                      <div className="grid h-11 w-11 place-items-center rounded-2xl bg-primary/10">
                        <s.icon className="h-5 w-5 text-primary" />
                      </div>
                      <span className="font-display text-4xl font-bold text-muted-foreground/25">{i + 1}</span>
                    </div>
                    <p className="mt-4 text-xs font-semibold uppercase tracking-[0.14em] text-primary">{s.step}</p>
                    <h3 className="font-display mt-1 text-lg font-bold">{s.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{s.text}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* roles */}
        <section id="roles" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-14 sm:px-6 sm:py-20">
          <div className="mb-10 text-center">
            <Badge variant="secondary" className="mb-3 rounded-full">Who it’s for</Badge>
            <h2 className="font-display text-2xl font-bold tracking-tight text-balance sm:text-4xl">
              Built for every side of hiring
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {roles.map((r) => (
              <Card key={r.title} className="card-lift flex flex-col rounded-2xl border-border/70 shadow-lg shadow-indigo-600/[0.05]">
                <CardHeader>
                  <div className="bg-brand-gradient mb-2 grid h-11 w-11 place-items-center rounded-2xl text-white shadow-lg shadow-indigo-600/25">
                    <r.icon className="h-5 w-5" />
                  </div>
                  <CardTitle className="font-display text-lg">{r.title}</CardTitle>
                  <CardDescription className="leading-relaxed">{r.text}</CardDescription>
                </CardHeader>
                <CardContent className="mt-auto pt-2">
                  <Button variant="outline" className="w-full rounded-full" onClick={() => navigate(r.to)}>
                    {r.cta}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* testimonial band */}
          <Card className="card-lift mt-8 rounded-2xl border-border/70 bg-muted/40">
            <CardContent className="flex flex-col items-center gap-4 p-8 text-center sm:p-10">
              <span className="bg-brand-gradient grid h-11 w-11 place-items-center rounded-2xl text-white shadow-lg shadow-indigo-600/25">
                <Quote className="h-5 w-5" />
              </span>
              <blockquote className="font-display max-w-3xl text-xl font-semibold leading-snug tracking-tight text-balance sm:text-2xl">
                “Instead of screening resumes, we explore real code. Schedio cut our shortlisting time in half.”
              </blockquote>
              <p className="text-sm text-muted-foreground">Hiring teams · Colleges · Student builders on Schedio</p>
            </CardContent>
          </Card>
        </section>

        {/* final CTA */}
        <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 sm:pb-24">
          <div className="bg-brand-gradient relative overflow-hidden rounded-3xl px-6 py-12 text-center text-white shadow-2xl shadow-indigo-600/30 sm:px-12 sm:py-16">
            <div
              className="pointer-events-none absolute inset-0 opacity-30"
              aria-hidden
              style={{
                backgroundImage:
                  'radial-gradient(500px 240px at 15% 10%, rgba(255,255,255,.25), transparent), radial-gradient(500px 260px at 85% 90%, rgba(255,255,255,.18), transparent)',
              }}
            />
            <div className="relative">
              <h2 className="font-display mx-auto max-w-2xl text-2xl font-bold tracking-tight text-balance sm:text-4xl">
                Start doing your own projects now
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-white/85 sm:text-base">
                Create an account as an individual, organization, or recruiter — free to start, verified by default.
              </p>
              <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Button
                  size="lg"
                  onClick={() => navigate('/wru')}
                  className="w-full rounded-full bg-white text-indigo-700 shadow-xl hover:bg-white/90 hover:shadow-2xl hover:brightness-100 sm:w-auto"
                >
                  Get started
                  <ArrowRight className="h-4 w-4" />
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => navigate('/SignIn')}
                  className="w-full rounded-full border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white sm:w-auto"
                >
                  Sign in
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/60">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2">
            <Brand compact />
            <span>© {new Date().getFullYear()} Schedio</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a href="mailto:teamschedio@gmail.com" className="hover:text-foreground">
              teamschedio@gmail.com
            </a>
            <Link to="/about" className="hover:text-foreground">About</Link>
            <Link to="/t&c" className="hover:text-foreground">Terms &amp; conditions</Link>
            <Link to="/Ins" className="hover:text-foreground">College onboarding</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default FrontPage;
