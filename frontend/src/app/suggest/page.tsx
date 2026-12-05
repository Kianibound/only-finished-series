import type { Metadata } from 'next';
import { SuggestClient } from '@/components/suggest/suggest-client';

export const metadata: Metadata = {
  title: 'Suggest a series | Finished Series',
  description: 'Finished series not in our list? Tell us so we can add it.',
};

export default function SuggestPage() {
  return <SuggestClient />;
}
