from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Iterable
import re
from urllib.parse import urlsplit

from backend.services.matching import evaluate_job_match
from backend.services.models import JobPosting, SearchPreference, SearchResponse, SearchResult, SourceStatus
from backend.services.regions import normalize_region
from backend.services.resume import extract_resume_profile
from backend.services.sources import _job_matches_query, _location_matches, SourceFetcher, SourceResult, adzuna_sources, live_sources


def search_jobs(resume_text: str, preferences: SearchPreference, sources: Iterable[SourceFetcher] | None = None) -> SearchResponse:
    profile = extract_resume_profile(resume_text)
    if not profile.resume_text or (profile.confidence == 'low' and not profile.extracted_skills):
        raise ValueError('Add more resume detail before running a match search.')

    region = normalize_region({'region': preferences.region})
    if not preferences.countries and region.countries:
        preferences.countries = region.countries

    source_pool = list(sources) if sources is not None else (adzuna_sources() if preferences.search_mode == 'adzuna' else live_sources())
    selected_sources = [source for source in source_pool if _source_enabled(source, preferences)]
    jobs: list[JobPosting] = []
    statuses: list[SourceStatus] = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        pending = [pool.submit(source, preferences) for source in selected_sources]
    for index, future in enumerate(pending, start=1):
        try:
            result: SourceResult = future.result()
            jobs.extend(result.jobs)
            statuses.append(result.status)
        except Exception as exc:
            statuses.append(SourceStatus(f'source-{index}', 'degraded', str(exc) or 'Source failed'))

    filtered = _dedupe_jobs(_filter_jobs(jobs, preferences))
    results = [SearchResult(job, evaluate_job_match(profile, job, preferences)) for job in filtered]
    results.sort(key=lambda result: (
        result.evaluation.score + min(30, 2 * _query_relevance(result.job, preferences)),
        result.job.source_id.startswith('official:'),
    ), reverse=True)
    return SearchResponse(results=results, source_statuses=statuses, fetched_at=datetime.now(timezone.utc).isoformat())


def _source_enabled(source: SourceFetcher, preferences: SearchPreference) -> bool:
    name = getattr(source, '__name__', '')
    if not preferences.sources:
        return True
    if name.startswith('fetch_deep_live'):
        return 'deep' in preferences.sources
    if name.startswith('fetch_arbeitnow'):
        return 'arbeitnow' in preferences.sources
    if name.startswith('fetch_remotive'):
        return 'remotive' in preferences.sources
    if name.startswith('fetch_adzuna'):
        return preferences.search_mode == 'adzuna' or 'adzuna' in preferences.sources
    if name.startswith('fetch_official'):
        return 'official' in preferences.sources
    if name.startswith('seeded'):
        return 'seeded' in preferences.sources
    return True


def _dedupe_jobs(jobs: list[JobPosting]) -> list[JobPosting]:
    seen: dict[str, JobPosting] = {}
    urls = set()
    for job in sorted(jobs, key=lambda item: not item.source_id.startswith('official:')):
        if job.apply_url in urls:
            continue
        urls.add(job.apply_url)
        seen.setdefault(_dedupe_key(job), job)
    return list(seen.values())


def _dedupe_key(job: JobPosting) -> str:
    semantic_key = '|'.join(_normalize_key(part) for part in (job.title, job.company, job.location))
    if semantic_key.count('|') == 2 and semantic_key.replace('|', ''):
        return semantic_key
    return _normalize_key(job.apply_url.split('?', 1)[0]) or _normalize_key(job.id)


def _filter_jobs(jobs: list[JobPosting], preferences: SearchPreference) -> list[JobPosting]:
    filtered: list[JobPosting] = []
    for job in jobs:
        if preferences.remote_only and job.remote != 'yes':
            continue
        if preferences.visa_sponsorship == 'required' and job.visa_sponsorship != 'yes':
            continue
        if not _location_matches(job, preferences):
            continue
        if job.source_id == 'seeded' and preferences.sources != ['seeded']:
            continue
        if job.source_id != 'seeded' and not _job_matches_query(job, preferences):
            continue
        try:
            url = urlsplit(job.apply_url)
            if url.scheme not in ('https', 'http') or not url.hostname or url.username or url.path in ('', '/'):
                continue
        except ValueError:
            continue
        filtered.append(job)
    return filtered


def _query_relevance(job: JobPosting, preferences: SearchPreference) -> int:
    stop_words = {'and', 'the', 'for', 'with', 'job', 'jobs', 'role', 'roles', 'remote', 'hybrid', 'onsite', 'senior', 'lead', 'staff', 'engineer', 'developer', 'manager', 'software', 'full', 'stack'}
    raw_terms = [term.lower() for term in re.findall(r'[a-z0-9+#.]+', preferences.query.lower()) if len(term) > 1]
    terms = [term for term in raw_terms if term not in stop_words] or raw_terms[:3]
    title = job.title.lower()
    tags = ' '.join(job.tags).lower()
    description = job.description.lower()
    score = 0
    for term in terms:
        if term in title:
            score += 5
        if term in tags:
            score += 3
        if term in description:
            score += 1
    phrase = preferences.query.lower().strip()
    if phrase and phrase in title:
        score += 8
    return score


def _normalize_key(value: str) -> str:
    return re.sub(r'[^a-z0-9]+', ' ', value.lower()).strip()
