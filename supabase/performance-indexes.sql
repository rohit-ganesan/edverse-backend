-- Tenant-scoped indexes for RLS performance

create index if not exists courses_tenant_id_idx on public.courses(tenant_id);
create index if not exists students_tenant_id_idx on public.students(tenant_id);
create index if not exists instructors_tenant_id_idx on public.instructors(tenant_id);
create index if not exists attendance_tenant_id_idx on public.attendance(tenant_id);
create index if not exists grades_tenant_id_idx on public.grades(tenant_id);
create index if not exists assignments_tenant_id_idx on public.assignments(tenant_id);
create index if not exists submissions_tenant_id_idx on public.submissions(tenant_id);
create index if not exists notifications_tenant_id_idx on public.notifications(tenant_id);
create index if not exists events_tenant_id_idx on public.events(tenant_id);
create index if not exists messages_tenant_id_idx on public.messages(tenant_id);

create index if not exists attendance_instructor_idx on public.attendance(instructor_id);
create index if not exists attendance_student_idx on public.attendance(student_id);
create index if not exists grades_instructor_idx on public.grades(instructor_id);
create index if not exists grades_student_idx on public.grades(student_id);
create index if not exists submissions_instructor_idx on public.submissions(instructor_id);
create index if not exists submissions_student_idx on public.submissions(student_id);
create index if not exists messages_sender_idx on public.messages(sender_id);
create index if not exists messages_recipient_idx on public.messages(recipient_id);

notify pgrst, 'reload schema';


