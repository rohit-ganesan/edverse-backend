-- ============================================================================
-- EdVerse: Domain Tables Tenant-Scoped RLS (ONE-GO)
-- Run AFTER secure-rls-migration.sql
-- This adds tenant_id to domain tables (if missing), backfills to a bootstrap
-- tenant, and sets strict tenant-scoped RLS policies.
-- ============================================================================

-- Create a default bootstrap tenant and capture its id for backfilling
do $$
declare
  v_bootstrap uuid;
begin
  select id into v_bootstrap from public.tenants where name = 'Bootstrap Tenant' limit 1;
  if v_bootstrap is null then
    insert into public.tenants (name, plan, status)
    values ('Bootstrap Tenant', 'free', 'active')
    returning id into v_bootstrap;
  end if;

  -- courses
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='courses' and column_name='tenant_id') then
    execute 'alter table public.courses add column tenant_id uuid';
  end if;
  execute 'update public.courses set tenant_id = coalesce(tenant_id, $1)' using v_bootstrap;
  if not exists (select 1 from information_schema.constraint_column_usage where table_schema='public' and table_name='courses' and constraint_name='courses_tenant_id_fkey') then
    execute 'alter table public.courses add constraint courses_tenant_id_fkey foreign key (tenant_id) references public.tenants(id) on delete cascade';
  end if;
  execute 'alter table public.courses alter column tenant_id set not null';

  -- students
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='students' and column_name='tenant_id') then
    execute 'alter table public.students add column tenant_id uuid';
  end if;
  execute 'update public.students set tenant_id = coalesce(tenant_id, $1)' using v_bootstrap;
  if not exists (select 1 from information_schema.constraint_column_usage where table_schema='public' and table_name='students' and constraint_name='students_tenant_id_fkey') then
    execute 'alter table public.students add constraint students_tenant_id_fkey foreign key (tenant_id) references public.tenants(id) on delete cascade';
  end if;
  execute 'alter table public.students alter column tenant_id set not null';

  -- instructors
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='instructors' and column_name='tenant_id') then
    execute 'alter table public.instructors add column tenant_id uuid';
  end if;
  execute 'update public.instructors set tenant_id = coalesce(tenant_id, $1)' using v_bootstrap;
  if not exists (select 1 from information_schema.constraint_column_usage where table_schema='public' and table_name='instructors' and constraint_name='instructors_tenant_id_fkey') then
    execute 'alter table public.instructors add constraint instructors_tenant_id_fkey foreign key (tenant_id) references public.tenants(id) on delete cascade';
  end if;
  execute 'alter table public.instructors alter column tenant_id set not null';

  -- attendance
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='attendance' and column_name='tenant_id') then
    execute 'alter table public.attendance add column tenant_id uuid';
  end if;
  execute 'update public.attendance set tenant_id = coalesce(tenant_id, $1)' using v_bootstrap;
  if not exists (select 1 from information_schema.constraint_column_usage where table_schema='public' and table_name='attendance' and constraint_name='attendance_tenant_id_fkey') then
    execute 'alter table public.attendance add constraint attendance_tenant_id_fkey foreign key (tenant_id) references public.tenants(id) on delete cascade';
  end if;
  execute 'alter table public.attendance alter column tenant_id set not null';

  -- grades
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='grades' and column_name='tenant_id') then
    execute 'alter table public.grades add column tenant_id uuid';
  end if;
  execute 'update public.grades set tenant_id = coalesce(tenant_id, $1)' using v_bootstrap;
  if not exists (select 1 from information_schema.constraint_column_usage where table_schema='public' and table_name='grades' and constraint_name='grades_tenant_id_fkey') then
    execute 'alter table public.grades add constraint grades_tenant_id_fkey foreign key (tenant_id) references public.tenants(id) on delete cascade';
  end if;
  execute 'alter table public.grades alter column tenant_id set not null';

  -- assignments
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='assignments' and column_name='tenant_id') then
    execute 'alter table public.assignments add column tenant_id uuid';
  end if;
  execute 'update public.assignments set tenant_id = coalesce(tenant_id, $1)' using v_bootstrap;
  if not exists (select 1 from information_schema.constraint_column_usage where table_schema='public' and table_name='assignments' and constraint_name='assignments_tenant_id_fkey') then
    execute 'alter table public.assignments add constraint assignments_tenant_id_fkey foreign key (tenant_id) references public.tenants(id) on delete cascade';
  end if;
  execute 'alter table public.assignments alter column tenant_id set not null';

  -- submissions
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='submissions' and column_name='tenant_id') then
    execute 'alter table public.submissions add column tenant_id uuid';
  end if;
  execute 'update public.submissions set tenant_id = coalesce(tenant_id, $1)' using v_bootstrap;
  if not exists (select 1 from information_schema.constraint_column_usage where table_schema='public' and table_name='submissions' and constraint_name='submissions_tenant_id_fkey') then
    execute 'alter table public.submissions add constraint submissions_tenant_id_fkey foreign key (tenant_id) references public.tenants(id) on delete cascade';
  end if;
  execute 'alter table public.submissions alter column tenant_id set not null';

  -- notifications
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='notifications' and column_name='tenant_id') then
    execute 'alter table public.notifications add column tenant_id uuid';
  end if;
  execute 'update public.notifications set tenant_id = coalesce(tenant_id, $1)' using v_bootstrap;
  if not exists (select 1 from information_schema.constraint_column_usage where table_schema='public' and table_name='notifications' and constraint_name='notifications_tenant_id_fkey') then
    execute 'alter table public.notifications add constraint notifications_tenant_id_fkey foreign key (tenant_id) references public.tenants(id) on delete cascade';
  end if;
  execute 'alter table public.notifications alter column tenant_id set not null';

  -- events
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='events' and column_name='tenant_id') then
    execute 'alter table public.events add column tenant_id uuid';
  end if;
  execute 'update public.events set tenant_id = coalesce(tenant_id, $1)' using v_bootstrap;
  if not exists (select 1 from information_schema.constraint_column_usage where table_schema='public' and table_name='events' and constraint_name='events_tenant_id_fkey') then
    execute 'alter table public.events add constraint events_tenant_id_fkey foreign key (tenant_id) references public.tenants(id) on delete cascade';
  end if;
  execute 'alter table public.events alter column tenant_id set not null';

  -- messages
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='messages' and column_name='tenant_id') then
    execute 'alter table public.messages add column tenant_id uuid';
  end if;
  execute 'update public.messages set tenant_id = coalesce(tenant_id, $1)' using v_bootstrap;
  if not exists (select 1 from information_schema.constraint_column_usage where table_schema='public' and table_name='messages' and constraint_name='messages_tenant_id_fkey') then
    execute 'alter table public.messages add constraint messages_tenant_id_fkey foreign key (tenant_id) references public.tenants(id) on delete cascade';
  end if;
  execute 'alter table public.messages alter column tenant_id set not null';
end$$;

-- Enable RLS on domain tables
alter table public.courses enable row level security;
alter table public.students enable row level security;
alter table public.instructors enable row level security;
alter table public.attendance enable row level security;
alter table public.grades enable row level security;
alter table public.assignments enable row level security;
alter table public.submissions enable row level security;
alter table public.notifications enable row level security;
alter table public.events enable row level security;
alter table public.messages enable row level security;

-- Drop ALL existing policies on domain tables dynamically (safer, idempotent)
do $$
declare
  t text;
  p record;
begin
  for t in select unnest(array[
    'courses','students','instructors','attendance','grades',
    'assignments','submissions','notifications','events','messages'
  ]) loop
    for p in select policyname from pg_policies where schemaname='public' and tablename=t loop
      execute format('drop policy if exists %I on public.%I', p.policyname, t);
    end loop;
  end loop;
end$$;

-- COURSES
create policy courses_select_by_membership on public.courses
  for select using (public.has_active_membership(courses.tenant_id));
create policy courses_write_admin_teacher on public.courses
  for all using (
    public.has_tenant_role(courses.tenant_id, array['owner','admin','teacher'])
  ) with check (
    public.has_tenant_role(courses.tenant_id, array['owner','admin','teacher'])
  );

-- STUDENTS
create policy students_select_by_membership_or_self on public.students
  for select using (
    public.has_active_membership(students.tenant_id) or students.id = auth.uid()
  );
create policy students_write_admin_or_self on public.students
  for all using (
    public.has_tenant_role(students.tenant_id, array['owner','admin']) or students.id = auth.uid()
  ) with check (
    public.has_tenant_role(students.tenant_id, array['owner','admin']) or students.id = auth.uid()
  );

-- INSTRUCTORS
create policy instructors_select_by_membership_or_self on public.instructors
  for select using (
    public.has_active_membership(instructors.tenant_id) or instructors.id = auth.uid()
  );
create policy instructors_write_admin_or_self on public.instructors
  for all using (
    public.has_tenant_role(instructors.tenant_id, array['owner','admin']) or instructors.id = auth.uid()
  ) with check (
    public.has_tenant_role(instructors.tenant_id, array['owner','admin']) or instructors.id = auth.uid()
  );

-- ATTENDANCE
create policy attendance_select_scoped on public.attendance
  for select using (
    public.has_active_membership(attendance.tenant_id) and (
      public.has_tenant_role(attendance.tenant_id, array['owner','admin']) or
      attendance.instructor_id = auth.uid() or
      attendance.student_id = auth.uid()
    )
  );
create policy attendance_write_admin_teacher on public.attendance
  for all using (
    public.has_tenant_role(attendance.tenant_id, array['owner','admin','teacher'])
  ) with check (
    public.has_tenant_role(attendance.tenant_id, array['owner','admin','teacher'])
  );

-- GRADES
create policy grades_select_scoped on public.grades
  for select using (
    public.has_active_membership(grades.tenant_id) and (
      public.has_tenant_role(grades.tenant_id, array['owner','admin']) or
      grades.instructor_id = auth.uid() or
      grades.student_id = auth.uid()
    )
  );
create policy grades_write_admin_teacher on public.grades
  for all using (
    public.has_tenant_role(grades.tenant_id, array['owner','admin','teacher'])
  ) with check (
    public.has_tenant_role(grades.tenant_id, array['owner','admin','teacher'])
  );

-- ASSIGNMENTS
create policy assignments_select_by_membership on public.assignments
  for select using (public.has_active_membership(assignments.tenant_id));
create policy assignments_write_admin_teacher on public.assignments
  for all using (
    public.has_tenant_role(assignments.tenant_id, array['owner','admin','teacher'])
  ) with check (
    public.has_tenant_role(assignments.tenant_id, array['owner','admin','teacher'])
  );

-- SUBMISSIONS
create policy submissions_select_scoped on public.submissions
  for select using (
    public.has_active_membership(submissions.tenant_id) and (
      public.has_tenant_role(submissions.tenant_id, array['owner','admin']) or
      submissions.instructor_id = auth.uid() or
      submissions.student_id = auth.uid()
    )
  );
create policy submissions_insert_student_self on public.submissions
  for insert with check (
    public.has_active_membership(submissions.tenant_id) and submissions.student_id = auth.uid()
  );
create policy submissions_update_student_or_instructor on public.submissions
  for update using (
    public.has_active_membership(submissions.tenant_id) and (
      submissions.student_id = auth.uid() or submissions.instructor_id = auth.uid() or public.has_tenant_role(submissions.tenant_id, array['owner','admin'])
    )
  );

-- NOTIFICATIONS
create policy notifications_select_by_membership on public.notifications
  for select using (public.has_active_membership(notifications.tenant_id));
create policy notifications_write_admin on public.notifications
  for all using (
    public.has_tenant_role(notifications.tenant_id, array['owner','admin'])
  ) with check (
    public.has_tenant_role(notifications.tenant_id, array['owner','admin'])
  );

-- EVENTS
create policy events_select_by_membership on public.events
  for select using (public.has_active_membership(events.tenant_id));
create policy events_write_admin_teacher on public.events
  for all using (
    public.has_tenant_role(events.tenant_id, array['owner','admin','teacher'])
  ) with check (
    public.has_tenant_role(events.tenant_id, array['owner','admin','teacher'])
  );

-- MESSAGES
create policy messages_select_scoped on public.messages
  for select using (
    public.has_active_membership(messages.tenant_id) and (
      messages.sender_id = auth.uid() or messages.recipient_id = auth.uid() or public.has_tenant_role(messages.tenant_id, array['owner','admin'])
    )
  );
create policy messages_insert_self_sender on public.messages
  for insert with check (
    public.has_active_membership(messages.tenant_id) and messages.sender_id = auth.uid()
  );
create policy messages_update_self_sender on public.messages
  for update using (
    public.has_active_membership(messages.tenant_id) and messages.sender_id = auth.uid()
  );

-- Ensure PostgREST reloads
notify pgrst, 'reload schema';

-- ============================================================================
-- Done
-- ============================================================================


