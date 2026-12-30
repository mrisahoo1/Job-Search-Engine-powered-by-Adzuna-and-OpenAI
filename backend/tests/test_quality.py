from dataclasses import replace
from unittest import TestCase
from unittest.mock import patch

from backend.services.search import _dedupe_jobs, _filter_jobs
from backend.services.signals import detect_country, detect_remote_signal, detect_visa_signal
from backend.services.sources import (
    _extract_job_from_html, _public_board_url, build_adzuna_url, fetch_deep_live,
    fetch_official_companies, DiscoveredJobLink,
)
from backend.tests.fixtures import MATCHING_JOB, BASE_PREFERENCES


class SearchQualityTests(TestCase):
    def setUp(self):
        self.preferences = replace(BASE_PREFERENCES, countries=['Germany'])
        self.job = replace(MATCHING_JOB, source_id='arbeitnow')

    def test_exact_market_uses_local_index(self):
        for country, code in [('Germany', 'de'), ('France', 'fr'), ('Netherlands', 'nl')]:
            prefs = replace(self.preferences, countries=[country])
            self.assertIn(f'/jobs/{code}/', build_adzuna_url(prefs, 'id', 'key'))
        with self.assertRaises(ValueError):
            build_adzuna_url(replace(self.preferences, countries=['Sweden']), 'id', 'key')

    def test_country_filter_requires_location_evidence(self):
        self.assertEqual(detect_country('Munich'), 'Germany')
        self.assertEqual(detect_country('Paris, FR'), 'France')
        jobs = [replace(self.job, country=value) for value in ('', 'France', 'Germany')]
        self.assertEqual(_filter_jobs(jobs, self.preferences), [jobs[-1]])

    def test_remote_and_sponsorship_false_positives(self):
        self.assertEqual(detect_remote_signal('Distributed systems experience'), 'unknown')
        self.assertEqual(detect_remote_signal('Not remote'), 'no')
        self.assertEqual(detect_visa_signal('Visa sponsorship is not available'), 'no')
        self.assertEqual(detect_visa_signal('Relocation support'), 'unknown')

    def test_no_generic_careers_or_example_listings(self):
        prefs = replace(self.preferences, official_companies=['bmw', 'example-greenhouse'])
        with patch('backend.services.sources._read_json') as request:
            self.assertEqual(fetch_official_companies(prefs).jobs, [])
            request.assert_not_called()
        self.assertEqual(_filter_jobs([replace(self.job, source_id='seeded')], prefs), [])

    def test_java_does_not_match_javascript(self):
        job = replace(self.job, title='JavaScript Engineer', tags=['JavaScript'])
        self.assertEqual(_filter_jobs([job], replace(self.preferences, query='Java engineer')), [])

    def test_expiry_prevents_visible_text_fallback(self):
        page = '<script type="application/ld+json">{"validThrough":"2020-01-01"}</script>'
        page += '<h1>Software Engineer</h1><p>Apply for a role in our Berlin development team.</p>'
        self.assertIsNone(_extract_job_from_html('https://jobs.lever.co/a/b', page, 'test', 'Test', '2026-01-01'))

    def test_skip_snippets_and_non_board_urls(self):
        self.assertFalse(_public_board_url('https://jobs.lever.co.example.org/a/b'))
        self.assertTrue(_public_board_url('https://jobs.lever.co/a/b'))
        link = DiscoveredJobLink('https://jobs.lever.co/a/b', 'Software Engineer', 'Apply', 'test', 'Test', True)
        with patch('backend.services.sources._fetch_deep_public_feeds', return_value=([], [])), \
             patch('backend.services.sources._discover_deep_links', return_value=([link], [])), \
             patch('backend.services.sources._read_text') as read:
            self.assertEqual(fetch_deep_live(self.preferences).jobs, [])
            read.assert_not_called()

    def test_employer_wins_duplicate(self):
        official = replace(self.job, source_id='official:stripe', apply_url='https://stripe.com/jobs/123')
        self.assertEqual(_dedupe_jobs([self.job, official]), [official])
