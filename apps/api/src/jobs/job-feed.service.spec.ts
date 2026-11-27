import { BadRequestException } from '@nestjs/common';
import { parseJobFeedXml, validateFeedUrlShape } from './job-feed.service';

describe('job feed import', () => {
  it('parses RSS items into importable jobs and normalizes publication dates', () => {
    const xml = `<?xml version="1.0"?>
      <rss version="2.0"><channel><title>Belgium Engineering Jobs</title>
        <item>
          <title>Backend Developer Node.js</title>
          <link>https://jobs.example.org/offers/backend-1</link>
          <guid>backend-1</guid>
          <pubDate>Mon, 26 Oct 2026 10:00:00 GMT</pubDate>
          <description><![CDATA[<p>Company: Example SA</p><p>Location: Brussels, Belgium</p><p>Build Node.js APIs and maintain backend services.</p>]]></description>
        </item>
        <item><title>Java Developer Junior</title><link>https://jobs.example.org/offers/java-2</link><description><![CDATA[Spring Boot and SQL internship in Brussels.]]></description></item>
      </channel></rss>`;
    const result = parseJobFeedXml('https://jobs.example.org/feed.xml', xml);
    expect(result.feedTitle).toBe('Belgium Engineering Jobs');
    expect(result.total).toBe(2);
    expect(result.items[0]).toMatchObject({
      title: 'Backend Developer Node.js',
      sourceUrl: 'https://jobs.example.org/offers/backend-1',
      canonicalUrl: 'https://jobs.example.org/offers/backend-1',
      sourceName: 'RSS/Atom · Belgium Engineering Jobs',
      publishedAt: '2026-10-26',
    });
    expect(result.items[0].description).toContain('Build Node.js APIs');
  });

  it('parses Atom alternate links and HTML summaries', () => {
    const xml = `<feed xmlns="http://www.w3.org/2005/Atom">
      <title>Atom jobs</title>
      <entry><title>Junior Java Developer</title><link rel="alternate" href="https://careers.example.org/java"/>
      <updated>2026-10-28T12:00:00Z</updated><summary type="html"><![CDATA[<p>Java and Spring Boot training position.</p>]]></summary></entry>
    </feed>`;
    const result = parseJobFeedXml('https://careers.example.org/atom.xml', xml);
    expect(result.feedTitle).toBe('Atom jobs');
    expect(result.items[0].sourceUrl).toBe('https://careers.example.org/java');
    expect(result.items[0].title).toBe('Junior Java Developer');
    expect(result.items[0].publishedAt).toBe('2026-10-28');
    expect(result.items[0].description).toContain('Java and Spring Boot');
  });

  it('rejects non-HTTPS and local feed URLs', () => {
    expect(() => validateFeedUrlShape('http://jobs.example.org/feed.xml')).toThrow(BadRequestException);
    expect(() => validateFeedUrlShape('https://localhost/feed.xml')).toThrow(BadRequestException);
    expect(() => validateFeedUrlShape('https://127.0.0.1/feed.xml')).toThrow(BadRequestException);
    expect(() => validateFeedUrlShape('https://jobs.example.org/feed.xml')).not.toThrow();
  });

  it('rejects a non-feed document and XML entity declarations', () => {
    expect(() => parseJobFeedXml('https://jobs.example.org/feed.xml', '<html><title>not a feed</title></html>')).toThrow(BadRequestException);
    expect(() => parseJobFeedXml('https://jobs.example.org/feed.xml', '<!DOCTYPE x [<!ENTITY a "b">]><rss><channel></channel></rss>')).toThrow(BadRequestException);
  });
});
