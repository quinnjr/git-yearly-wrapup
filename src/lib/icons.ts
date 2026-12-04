import { faGithub, faGitlab, faBitbucket } from '@fortawesome/free-brands-svg-icons';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import type { Provider } from './types';

export const PROVIDER_ICON: Record<Provider, IconDefinition> = {
	github: faGithub,
	gitlab: faGitlab,
	bitbucket: faBitbucket
};

export const PROVIDER_NAME: Record<Provider, string> = {
	github: 'GitHub',
	gitlab: 'GitLab',
	bitbucket: 'Bitbucket'
};
