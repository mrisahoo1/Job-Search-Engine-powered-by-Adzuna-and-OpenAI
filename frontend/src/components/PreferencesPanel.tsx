import { Database, Globe2, Search, SlidersHorizontal } from 'lucide-react';
import type { RegionId, SearchMode, SearchPreference, VisaPreference } from '../lib/types';

const regions: Array<{ id: RegionId; label: string; countries: string[] }> = [
  { id: 'eu_uk', label: 'EU + UK', countries: ['Germany', 'Netherlands', 'Ireland', 'France', 'Spain', 'Sweden', 'Denmark', 'United Kingdom'] },
  { id: 'india', label: 'India', countries: ['India'] },
  { id: 'us', label: 'United States', countries: ['United States'] },
  { id: 'australia', label: 'Australia', countries: ['Australia'] },
  { id: 'remote_global', label: 'Remote / Global', countries: [] },
];
const sourceOptions = [
  { id: 'deep', label: 'Feeds + web search' },
  { id: 'arbeitnow', label: 'Arbeitnow feed' },
  { id: 'remotive', label: 'Remotive feed' },
  { id: 'official', label: 'Official sites' },

];
const companyOptions = [
  { id: 'cloudflare', label: 'Cloudflare' },
  { id: 'stripe', label: 'Stripe' },
  { id: 'gitlab', label: 'GitLab' },
];

interface PreferencesPanelProps { preferences: SearchPreference; onChange: (preferences: SearchPreference) => void; onSearch: () => void; disabled: boolean; loading: boolean; }

export function PreferencesPanel({ preferences, onChange, onSearch, disabled, loading }: PreferencesPanelProps) {
  const adzuna = preferences.searchMode === 'adzuna';
  const markets = ['United Kingdom', 'Germany', 'France', 'Netherlands'];
  const countries = adzuna ? markets : regions[0].countries;
  function setRegion(region: RegionId) {
    const option = regions.find((item) => item.id === region) ?? regions[0];
    onChange({ ...preferences, region, countries: adzuna && region === 'eu_uk' ? ['United Kingdom'] : option.countries });
  }
  function toggleSource(source: string, active: boolean) {
    onChange({ ...preferences, sources: active ? Array.from(new Set([...preferences.sources, source])) : preferences.sources.filter((item) => item !== source) });
  }
  function toggleCompany(company: string, active: boolean) {
    onChange({ ...preferences, officialCompanies: active ? Array.from(new Set([...preferences.officialCompanies, company])) : preferences.officialCompanies.filter((item) => item !== company) });
  }
  function setMode(mode: SearchMode) {
    if (mode === preferences.searchMode) return;
    const region = mode === 'adzuna' && preferences.region === 'remote_global' ? 'eu_uk' : preferences.region;
    const resetMarket = mode === 'adzuna' && region === 'eu_uk' && (preferences.countries.length !== 1 || !markets.includes(preferences.countries[0]));
    onChange({ ...preferences, region, countries: resetMarket ? ['United Kingdom'] : preferences.countries, searchMode: mode, sources: mode === 'adzuna' ? ['adzuna'] : ['deep', 'official'] });
  }

  return (
    <section className="panel panel--preferences" aria-labelledby="preferences-heading">
      <div className="panel__header"><div><p className="eyebrow">02 / Preferences</p><h2 id="preferences-heading">Search settings</h2></div><SlidersHorizontal size={20} /></div>
      <div className="tab-row" role="group" aria-label="Search mode">
        <button type="button" aria-pressed={!adzuna} className={preferences.searchMode === 'live' ? 'active' : ''} onClick={() => setMode('live')}><Globe2 size={16} /> Live search</button>
        <button type="button" aria-pressed={adzuna} className={preferences.searchMode === 'adzuna' ? 'active' : ''} onClick={() => setMode('adzuna')}><Database size={16} /> Adzuna</button>
      </div>
      <label className="field-label" htmlFor="query">Target role</label>
      <input id="query" value={preferences.query} onChange={(event) => onChange({ ...preferences, query: event.target.value })} />
      <div className="locations"><div><label className="field-label" htmlFor="region">Region</label>
      <select id="region" value={preferences.region} onChange={(event) => setRegion(event.target.value as RegionId)}>
        {regions.filter(item => !adzuna || item.id !== 'remote_global').map((region) => <option key={region.id} value={region.id}>{region.label}</option>)}
      </select>
      </div>
      {preferences.region === 'eu_uk' && <div>
        <label className="field-label" htmlFor="country">Country</label>
        <select id="country" value={preferences.countries.length === 1 ? preferences.countries[0] : ''}
          onChange={event => onChange({...preferences, countries: event.target.value ? [event.target.value] : countries})}>
          {!adzuna && <option value="">All listed</option>}
          {countries.map(name => <option key={name}>{name}</option>)}
        </select>
      </div>}
      </div>
      <details><summary>Sources and filters</summary>
      {preferences.searchMode === 'live' && (
        <fieldset className="country-grid"><legend>Live sources</legend>{sourceOptions.map((source) => <label key={source.id}><input type="checkbox" checked={preferences.sources.includes(source.id)} onChange={(event) => toggleSource(source.id, event.target.checked)} />{source.label}</label>)}</fieldset>
      )}
      {preferences.searchMode === 'live' && preferences.sources.includes('official') && (
        <fieldset className="country-grid"><legend>Official sites</legend>{companyOptions.map((company) => <label key={company.id}><input type="checkbox" checked={preferences.officialCompanies.includes(company.id)} onChange={(event) => toggleCompany(company.id, event.target.checked)} />{company.label}</label>)}</fieldset>
      )}
      <div className="inline-fields">
        <label><input type="checkbox" checked={preferences.remoteOnly} onChange={(event) => onChange({ ...preferences, remoteOnly: event.target.checked })} />Remote only</label>
        <label>Visa sponsorship<select value={preferences.visaSponsorship} onChange={(event) => onChange({ ...preferences, visaSponsorship: event.target.value as VisaPreference })}><option value="preferred">Preferred</option><option value="required">Required</option><option value="any">Any</option></select></label>
      </div>
      </details>
      {!preferences.sources.length && <small>Select at least one source.</small>}
      {preferences.sources.includes('official') && !preferences.officialCompanies.length && <small>Select a company or turn off official sites.</small>}
      <button className="primary-button" type="button" onClick={onSearch} disabled={disabled || loading || !preferences.sources.length || (preferences.sources.includes('official') && !preferences.officialCompanies.length) || !preferences.query.trim()}><Search size={18} />{loading ? 'Searching' : `Run ${preferences.searchMode === 'adzuna' ? 'Adzuna' : 'live'} search`}</button>
    </section>
  );
}

