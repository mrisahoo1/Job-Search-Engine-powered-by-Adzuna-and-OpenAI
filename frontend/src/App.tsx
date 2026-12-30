import { useMemo, useState } from 'react';
import { Compass, Bookmark, ArrowRight, Search } from 'lucide-react';
import type { FitEvaluation, JobPosting, Prospect, SearchPreference, SearchResponse, SearchResult, SourceStatus } from './lib/types';
import { JobResults } from './components/JobResults';
import { PreferencesPanel } from './components/PreferencesPanel';
import { ProspectBoard } from './components/ProspectBoard';
import { ResumePanel } from './components/ResumePanel';
import { SelectedJobWorkspace } from './components/SelectedJobWorkspace';
import { createProspectStore } from './lib/prospects';

const sampleResume = `Maya Rao
Senior Full Stack Engineer
Built TypeScript and React product dashboards, Node.js APIs, PostgreSQL data models, and CI/CD deployments on Vercel.
Led migration work across distributed teams and improved API response times by 35%.
Experience with accessibility, testing, product analytics, and stakeholder communication.`;

const defaultPreferences: SearchPreference = {
  query: 'software engineer',
  region: 'eu_uk',
  countries: ['Germany', 'Netherlands', 'Ireland', 'France', 'Spain', 'Sweden', 'Denmark', 'United Kingdom'],
  remoteOnly: false,
  visaSponsorship: 'preferred',
  sources: ['deep', 'official'],
  officialCompanies: ['stripe', 'cloudflare', 'gitlab'],
  searchMode: 'live',
};

export function App() {
  const prospectStore = useMemo(() => createProspectStore(), []);
  const [resumeText, setResumeText] = useState(sampleResume);
  const [preferences, setPreferences] = useState<SearchPreference>(defaultPreferences);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [sourceStatuses, setSourceStatuses] = useState<SourceStatus[]>([]);
  const [selected, setSelected] = useState<SearchResult | null>(null);
  const [prospects, setProspects] = useState<Prospect[]>(() => prospectStore.listProspects());
  const [parsing, setParsing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [savedView, setSavedView] = useState(false);
  const [snapshot, setSnapshot] = useState(sampleResume);
  const [revision, setRevision] = useState(0);

  async function runSearch(demo = false) {
    const cv = demo ? sampleResume : resumeText;
    const filters = demo ? { ...defaultPreferences, sources: ['seeded'] } : preferences;
    setResults([]);
    setSelected(null);
    setSourceStatuses([]);
    setRevision(value => value + 1);
    setSnapshot(cv);
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resumeText: cv, preferences: filters }),
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => ({}));
        throw new Error(failure.message || 'Search service unavailable. Check the API and try again.');
      }
      const payload = await response.json() as SearchResponse;
      setResults(payload.results);
      setSourceStatuses(payload.sourceStatuses);
      setSelected(payload.results[0] ?? null);
      if (!payload.results.length) {
        const unavailable = payload.sourceStatuses.every(source => source.status !== 'available');
        setError(unavailable
          ? payload.sourceStatuses[0]?.message || 'No results. Check the source report or try another source.'
          : 'No matches found. Try a broader role or relax the remote and visa filters.');
      }
    } catch (apiError) {
      setError(apiError instanceof Error ? apiError.message : 'Search failed.');
    } finally {
      setLoading(false);
    }
  }

  function saveProspect(job: JobPosting, evaluation: FitEvaluation) {
    prospectStore.saveProspect(job, evaluation);
    setProspects(prospectStore.listProspects());
  }

  function updateProspect(id: string, patch: Partial<Pick<Prospect, 'status' | 'notes' | 'nextAction'>>) {
    prospectStore.updateProspect(id, patch);
    setProspects(prospectStore.listProspects());
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <strong><Compass size={29}/> Trailhead</strong>
        <nav aria-label="Workspace">
          <button aria-pressed={!savedView} onClick={() => setSavedView(false)}><Search size={16}/>Discover</button>
          <button aria-pressed={savedView} onClick={() => setSavedView(true)}><Bookmark size={16}/>Saved ({prospects.length})</button>
        </nav>
      </header>
      <div hidden={savedView}>
        <section className="hero">
          <p className="eyebrow">Job search workspace</p>
          <h1>Find your next role.</h1>
          <p>Compare jobs against your resume and tailor each application.</p>
          <button disabled={loading || parsing} onClick={() => runSearch(true)}>Try a sample search <ArrowRight size={16}/></button>
        </section>
      <fieldset disabled={loading} className="control-grid" aria-label="Search controls">
        <ResumePanel parsing={parsing} onParsing={setParsing} sample={resumeText === sampleResume} resumeText={resumeText} onChange={setResumeText} onLoadSample={() => setResumeText(sampleResume)} />
        <PreferencesPanel preferences={preferences} onChange={setPreferences} onSearch={() => runSearch()} loading={loading} disabled={parsing || !resumeText.trim()} />
      </fieldset>
      {loading && <p role="status">Checking sources and scoring roles...</p>}
      {revision > 0 && !loading && <div ref={node => { if (node && node.dataset.seen !== String(revision)) { node.dataset.seen = String(revision); node.scrollIntoView(); } }} />}
      {sourceStatuses.length > 0 && (
        <details className="source-strip" aria-label="Source status">
          <summary>Source report &middot; {sourceStatuses.length} checked</summary>
          {sourceStatuses.map((status) => (
            <span key={`${status.sourceId}-${status.message}`} className={`source-pill source-pill--${status.status}`}>
              {status.sourceId} / {status.status} &mdash; {status.message}
            </span>
          ))}
        </details>
      )}

      {error && <div className="notice" role="status">{error}</div>}

      {selected && <section className="work-grid">
        <JobResults results={results} selectedId={selected?.job.id} onSelect={setSelected} loading={loading} />
        <SelectedJobWorkspace key={selected.job.id} saved={prospects.some(p => p.job.id === selected.job.id || p.job.applyUrl === selected.job.applyUrl)} selected={selected} resumeText={snapshot} onSaveProspect={saveProspect} />
      </section>}
      </div>
      {savedView && <ProspectBoard prospects={prospects} onUpdateProspect={updateProspect} />}
    </main>
  );
}
