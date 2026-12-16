import { redirect } from 'next/navigation';

/** The old address of AdSpace; links and bookmarks keep working, with their tabs. */
export default async function OldEarn(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(await props.searchParams)) for (const one of [v].flat()) if (one !== undefined) query.append(k, one);
  const rest = query.toString();
  redirect(rest ? `/adspace?${rest}` : '/adspace');
}
