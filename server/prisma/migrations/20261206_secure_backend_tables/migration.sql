-- These tables are accessed through the authenticated Express API using Prisma.
-- Browser roles must not bypass the API's ownership checks via the Data API.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_learning_context ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roadmaps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roadmap_phases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roadmap_topics ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profiles, public.conversations, public.conversation_messages,
  public.conversation_learning_context, public.roadmaps, public.roadmap_phases,
  public.roadmap_topics FROM anon, authenticated;
