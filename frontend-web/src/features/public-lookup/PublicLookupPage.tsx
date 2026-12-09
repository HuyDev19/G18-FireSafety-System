import { useSearchParams } from 'react-router-dom';
import { Pc03VerificationCard } from '../inspections/pc03/Pc03VerificationCard';
import { PDF_HASH_PARAM } from '../inspections/pc03/verification';

export function PublicLookupPage() {
  const [search] = useSearchParams();
  if (search.has(PDF_HASH_PARAM)) {
    return <Pc03VerificationCard value={search.get(PDF_HASH_PARAM)} />;
  }

  return <div>Cổng tra cứu an toàn PCCC công khai</div>;
}
