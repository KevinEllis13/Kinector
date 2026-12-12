-- Admin assistant: parent emails, so the assistant can draft emails as well as texts.
-- Emails are sent from the staff member's own email app, so nothing else is stored.
alter table public.student_contacts
  add column parent_email text not null default '' check (parent_email = '' or (length(parent_email) <= 120 and parent_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  add column parent2_email text not null default '' check (parent2_email = '' or (length(parent2_email) <= 120 and parent2_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'));
