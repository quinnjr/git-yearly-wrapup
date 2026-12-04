import type { CollectResponse, DayCount, RepoRef } from '../../types';
import { localMidnightIso } from '../../time';
import { authHeaders } from '../oauth';
import { ProviderError, providerJson } from '../budget';
import type { CollectCtx } from './ctx';

interface GhRepoContribution {
	repository: null | {
		databaseId: number;
		nameWithOwner: string;
		isPrivate: boolean;
		primaryLanguage: { name: string } | null;
	};
	contributions: { nodes: { occurredAt: string; commitCount: number }[] };
}

interface GhCollection {
	totalCommitContributions: number;
	restrictedContributionsCount: number;
	commitContributionsByRepository: GhRepoContribution[];
}

interface GhResponse {
	data?: { viewer: Record<string, GhCollection | null> } | null;
	errors?: { message: string }[];
}

export interface Range {
	from: string;
	to: string;
}

/** Jan 1..now split at quarter boundaries (in `tz`), so no repo exceeds 100 contribution days per range. */
export function githubQuarters(year: number, tz: string, now: Date): Range[] {
	const starts = [1, 4, 7, 10].map((m) => localMidnightIso(year, m, 1, tz));
	const end = localMidnightIso(year + 1, 1, 1, tz);
	const out: Range[] = [];
	for (let i = 0; i < starts.length; i++) {
		const from = starts[i];
		if (Date.parse(from) > now.getTime()) {
			break;
		}
		const next = i + 1 < starts.length ? starts[i + 1] : end;
		const to = Math.min(Date.parse(next) - 1, now.getTime());
		out.push({ from, to: new Date(to).toISOString() });
	}
	return out;
}

export function githubQuery(ranges: Range[]): string {
	const blocks = ranges.map(
		(r, i) => `q${i}: contributionsCollection(from: "${r.from}", to: "${r.to}") {
      totalCommitContributions
      restrictedContributionsCount
      commitContributionsByRepository(maxRepositories: 100) {
        repository { databaseId nameWithOwner isPrivate primaryLanguage { name } }
        contributions(first: 100) { nodes { occurredAt commitCount } }
      }
    }`
	);
	return `query { viewer { ${blocks.join('\n    ')} } }`;
}

export function normalizeGithub(json: GhResponse): {
	days: DayCount[];
	repos: RepoRef[];
	privateContributions: number;
} {
	if (!json.data?.viewer) {
		throw new ProviderError(502);
	}
	const days: DayCount[] = [];
	const repos = new Map<string, RepoRef>();
	let privateContributions = 0;
	const keys = Object.keys(json.data.viewer).sort();
	for (const k of keys) {
		const c = json.data.viewer[k];
		if (!c) {
			continue;
		}
		privateContributions += c.restrictedContributionsCount ?? 0;
		for (const rc of c.commitContributionsByRepository ?? []) {
			if (!rc?.repository) {
				continue;
			}
			const key = `github:${rc.repository.databaseId}`;
			if (!repos.has(key)) {
				repos.set(key, {
					key,
					provider: 'github',
					name: rc.repository.nameWithOwner,
					private: rc.repository.isPrivate,
					language: rc.repository.primaryLanguage?.name ?? null
				});
			}
			for (const n of rc.contributions.nodes) {
				days.push({ date: n.occurredAt.slice(0, 10), repo: key, count: n.commitCount });
			}
		}
	}
	return { days, repos: [...repos.values()], privateContributions };
}

export async function collectGithub(ctx: CollectCtx): Promise<CollectResponse> {
	const res = await ctx.fetch('https://api.github.com/graphql', {
		method: 'POST',
		headers: { ...authHeaders(ctx.token), 'Content-Type': 'application/json' },
		body: JSON.stringify({ query: githubQuery(githubQuarters(ctx.year, ctx.tz, ctx.now)) })
	});
	const r = normalizeGithub(await providerJson<GhResponse>(res));
	return {
		...r,
		next: null,
		progress: { done: 1, total: 1, label: `${r.repos.length} public repos` }
	};
}
