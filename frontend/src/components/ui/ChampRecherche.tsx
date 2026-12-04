'use client';

import { useEffect, useRef, useState } from 'react';

interface Props {
  /** Valeur appliquée (celle qui sert au filtrage). */
  value: string;
  /** Appelé une fois la frappe terminée (délai court) ou à l'effacement. */
  onChange: (valeur: string) => void;
  placeholder?: string;
  className?: string;
}

/** Champ de recherche commun aux listes : loupe, effacement en un clic, filtrage dès que la frappe s'arrête. */
export default function ChampRecherche({ value, onChange, placeholder = 'Rechercher…', className = '' }: Props) {
  const [saisie, setSaisie] = useState(value);
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { setSaisie(value); }, [value]);
  useEffect(() => () => { if (minuteur.current) clearTimeout(minuteur.current); }, []);

  const saisir = (v: string) => {
    setSaisie(v);
    if (minuteur.current) clearTimeout(minuteur.current);
    minuteur.current = setTimeout(() => onChange(v.trim()), 350);
  };
  const effacer = () => { if (minuteur.current) clearTimeout(minuteur.current); setSaisie(''); onChange(''); };

  return (
    <div className={`relative w-full sm:w-72 ${className}`}>
      <svg aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 10.5a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0z" /></svg>
      <input type="search" value={saisie} onChange={e => saisir(e.target.value)} placeholder={placeholder} aria-label={placeholder}
        className="input-field !pl-9 !pr-8 !py-1.5 text-sm [&::-webkit-search-cancel-button]:hidden" />
      {saisie && (
        <button type="button" onClick={effacer} aria-label="Effacer la recherche" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      )}
    </div>
  );
}
