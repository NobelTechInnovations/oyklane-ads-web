/** What a suggestion rests on, from the ads knowledge pack, with how strong each item is. */
export interface KnowledgeRef {
  id: string;
  label: string;
  evidence: 'rule' | 'evidence' | 'idea_to_test' | 'proven_here';
}

const EVIDENCE: Record<KnowledgeRef['evidence'], string> = {
  rule: 'rule',
  evidence: 'evidence',
  idea_to_test: 'idea to test',
  proven_here: 'proven on Oyklane',
};

/** "Based on: Budget steps of 20% every 3 days (rule), …" in small grey text. */
export function BasisLine({ basis, className = '' }: { basis: KnowledgeRef[] | undefined; className?: string }) {
  if (!basis?.length) return null;
  return (
    <p className={`text-[12px] text-mute ${className}`}>
      Based on:{' '}
      {basis.map((b, i) => (
        <span key={b.id} title={b.id}>
          {b.label} ({EVIDENCE[b.evidence]}){i < basis.length - 1 ? ', ' : ''}
        </span>
      ))}
    </p>
  );
}

/** Marks findings made from fewer than about 50 results. */
export function EarlySignal() {
  return (
    <span
      className="rounded border border-line px-1.5 py-0.5 text-[11px] font-semibold text-mute"
      title="Fewer than about 50 results in 7 days. Treat it as an early signal, not a verdict."
    >
      Early signal
    </span>
  );
}
