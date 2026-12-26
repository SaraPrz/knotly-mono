// Contextual return link shown in learning pages when the weaver already has a
// saved project. Learning never modifies project progress.
import React from 'react';
import { useStore, go } from './store';
import { Btn } from './components';

export function ProjectReturn({ projectId }: { projectId?: string }) {
  const { projects, lang } = useStore();
  const fa = lang === 'fa';
  const target = projectId
    ? projects.find((p) => p.id === projectId)
    : [...projects].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0];
  if (!target) return null;
  const weaving = target.status === 'weaving' && !target.progress.done;
  return <div className="lesson-return-slot" data-testid="lesson-project-return">
    <Btn small kind="ghost" onClick={() => go('project/' + target.id)}>
      {weaving
        ? (fa ? `بازگشت به بافت پروژه من: ${target.name}` : `Back to my weaving: ${target.name}`)
        : (fa ? `بازگشت به پروژه من: ${target.name}` : `Back to my project: ${target.name}`)}
    </Btn>
    {weaving && target.progress.knot > 0 && <small>{fa ? `پیشرفت ذخیره‌شده: گره ${target.progress.knot + 1}` : `Saved at knot ${target.progress.knot + 1}`}</small>}
  </div>;
}
