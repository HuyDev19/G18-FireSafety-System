import { useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import type { RoleCode } from '../../types/pccc.types';
import { IncidentsTab } from './violations/IncidentsTab';
import { ViolationsTab } from './violations/ViolationsTab';
import { OwnerViolationView } from './violations/OwnerViolationView';
import { officerRoles } from './violations/violations.types';

export function ViolationIncidentPage() {
  const user = useAuthStore(state => state.user);
  return user ? <Workspace key={user.id + user.role} role={user.role} /> : null;
}

function Workspace({ role }: { role: RoleCode }) {
  const [tab, setTab] = useState<'violations' | 'incidents'>('violations');
  const tabs = [
    { id: 'violations', label: 'Vi phạm PCCC' },
    { id: 'incidents', label: 'Sự cố cháy nổ' },
  ] as const;

  return (
    <section aria-labelledby="violation-incident-heading" className="w-full min-w-0 space-y-5 text-slate-900">
      <h1 id="violation-incident-heading" className="text-2xl font-bold tracking-tight text-[#0d3b6e]">
        {role === 'OWNER' ? 'Vi phạm của cơ sở' : 'Vi phạm và sự cố cháy nổ'}
      </h1>
      {role === 'OWNER' ? (
        <OwnerViolationView />
      ) : (
        <div className="w-full min-w-0 rounded-lg border border-slate-200 bg-white p-4 sm:p-6">
          <nav aria-label="Phân hệ theo dõi" className="mb-5 flex gap-3 border-b border-slate-200">
            {tabs
              .filter(item => item.id === 'violations' || officerRoles.includes(role))
              .map(item => (
                <button
                  key={item.id}
                  type="button"
                  aria-current={tab === item.id ? 'page' : undefined}
                  onClick={() => setTab(item.id)}
                  className={
                    'border-b-2 px-2 py-3 text-sm font-semibold ' +
                    (tab === item.id ? 'border-blue-800 text-blue-900' : 'border-transparent text-slate-600')
                  }
                >
                  {item.label}
                </button>
              ))}
          </nav>
          {tab === 'incidents' ? <IncidentsTab role={role} /> : <ViolationsTab role={role} />}
        </div>
      )}
    </section>
  );
}
