import "jsr:@supabase/supabase-js@2";

// ZIFEK — QUIZ PARTAGÉ (public)
// Actions : get (quiz + auteur), submit (tentative), results (créateur).

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

type Row = Record<string, unknown>;

const MAX_QUESTIONS = 40;

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function cleanUsername(value: unknown): string {
  return String(value || "").trim().replace(/[%_]/g, "").slice(0, 60);
}

function cleanName(value: unknown): string {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 60);
}

function normalizeText(value: unknown): string {
  return String(value ?? "").replace(",", ".").trim().toLowerCase();
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const { createClient } = await import("jsr:@supabase/supabase-js@2");
  const admin = createClient(supabaseUrl, serviceKey);

  let body: Row = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: "Requête invalide" }, 400);
  }

  const action = String(body.action || "");
  const quizId = String(body.quizId || "").slice(0, 80);
  const username = cleanUsername(body.username);

  const resolveQuiz = async () => {
    if (!quizId) return { error: "Quiz introuvable." } as const;
    if (!username) return { error: "Auteur introuvable." } as const;

    const { data: creator, error: creatorError } = await admin
      .from("users")
      .select("id, name, user_name, image, nomcommerce")
      .ilike("user_name", username)
      .maybeSingle();
    if (creatorError) return { error: creatorError.message } as const;
    if (!creator) return { error: "Auteur introuvable." } as const;

    const { data: quiz, error: quizError } = await admin
      .from("zifek_quizzes")
      .select("id, user_id, title, subject, difficulty, duration_seconds, layout, questions, source_label, created_at")
      .eq("id", quizId)
      .maybeSingle();
    if (quizError) return { error: quizError.message } as const;
    if (!quiz) return { error: "Quiz introuvable." } as const;
    if (Number((quiz as Row).user_id) !== Number((creator as Row).id)) {
      return { error: "Quiz introuvable." } as const;
    }
    return { creator: creator as Row, quiz: quiz as Row } as const;
  };

  try {
    if (action === "get") {
      const resolved = await resolveQuiz();
      if ("error" in resolved) return json({ error: resolved.error }, 404);
      const { creator, quiz } = resolved;

      return json({
        ok: true,
        quiz: {
          id: quiz.id,
          title: quiz.title,
          subject: quiz.subject,
          difficulty: quiz.difficulty,
          durationSeconds: quiz.duration_seconds,
          layout: quiz.layout,
          questions: quiz.questions,
          sourceLabel: quiz.source_label,
          createdAt: quiz.created_at,
        },
        creator: {
          id: creator.id,
          name: creator.name || creator.user_name || "Créateur Zifek",
          userName: creator.user_name || "",
          image: creator.image || "",
          commerce: creator.nomcommerce || "",
        },
      });
    }

    if (action === "submit") {
      const resolved = await resolveQuiz();
      if ("error" in resolved) return json({ error: resolved.error }, 404);
      const { quiz } = resolved;

      const questions = Array.isArray(quiz.questions) ? (quiz.questions as Row[]).slice(0, MAX_QUESTIONS) : [];
      if (questions.length === 0) return json({ error: "Ce quiz ne contient aucune question." }, 400);

      const incoming = Array.isArray(body.answers) ? (body.answers as Row[]) : [];
      let score = 0;

      const graded = questions.map((question) => {
        const questionId = String(question.id || "");
        const answer = incoming.find((item) => String(item?.questionId || "") === questionId);
        const selectedIndex = answer && answer.selectedIndex != null ? Number(answer.selectedIndex) : null;
        let correct = false;

        if (question.type === "numeric") {
          const expected = normalizeText(question.correctValue);
          const given = normalizeText(answer?.selectedValue ?? answer?.value ?? "");
          correct = expected.length > 0 && expected === given;
        } else {
          correct = selectedIndex !== null && Number.isFinite(selectedIndex)
            && selectedIndex === Number(question.correctIndex);
        }

        if (correct) score += 1;
        return {
          questionId,
          selectedIndex: selectedIndex !== null && Number.isFinite(selectedIndex) ? selectedIndex : null,
          correct,
        };
      });

      const total = questions.length;
      const participant = cleanName(body.participantName);
      const participantEmail = String(body.participantEmail || "").trim().slice(0, 160) || null;
      const userId = Number(body.userId);

      const { data: inserted, error: insertError } = await admin
        .from("zifek_quiz_attempts")
        .insert({
          id: crypto.randomUUID(),
          quiz_id: String(quiz.id),
          user_id: Number.isFinite(userId) && userId > 0 ? userId : null,
          score,
          total,
          duration_seconds: clampNumber(quiz.duration_seconds, 30, 7200, 300),
          elapsed_seconds: clampNumber(body.elapsedSeconds, 0, 7200, 0),
          finished_reason: body.finishedReason === "timeout" ? "timeout" : "completed",
          answers: graded,
          participant_name: participant || (Number.isFinite(userId) && userId > 0 ? "Membre Zifek" : "Visiteur"),
          participant_email: participantEmail,
        })
        .select("id")
        .maybeSingle();

      if (insertError) return json({ error: insertError.message }, 500);

      return json({ ok: true, attemptId: inserted?.id || null, score, total });
    }

    // Compteur de participants par quiz (affiché sur les cartes de l'app).
    if (action === "counts") {
      const callerId = Number(body.callerId);
      if (!Number.isFinite(callerId) || callerId <= 0) return json({ ok: true, counts: {} });

      const { data: quizzes, error: quizzesError } = await admin
        .from("zifek_quizzes")
        .select("id")
        .eq("user_id", callerId);
      if (quizzesError) return json({ error: quizzesError.message }, 500);

      const ids = ((quizzes || []) as Row[]).map((row) => String(row.id));
      if (ids.length === 0) return json({ ok: true, counts: {} });

      const { data: rows, error: rowsError } = await admin
        .from("zifek_quiz_attempts")
        .select("id, quiz_id, user_id, participant_name, score, total, elapsed_seconds")
        .in("quiz_id", ids)
        .order("score", { ascending: false })
        .order("elapsed_seconds", { ascending: true })
        .limit(5000);
      if (rowsError) return json({ error: rowsError.message }, 500);

      const buckets: Record<string, { attempts: number; participants: Set<string> }> = {};
      const tops: Record<string, { name: string; score: number; total: number; elapsedSeconds: number }[]> = {};
      for (const row of (rows || []) as Row[]) {
        const quizKey = String(row.quiz_id || "");
        if (!quizKey) continue;
        if (!buckets[quizKey]) buckets[quizKey] = { attempts: 0, participants: new Set<string>() };
        const bucket = buckets[quizKey];
        bucket.attempts += 1;
        const rawName = String(row.participant_name || "").trim();
        const name = rawName || "Visiteur";
        const normalized = rawName.toLowerCase();
        const key = normalized && normalized !== "visiteur" && normalized !== "membre zifek"
          ? `n:${normalized}`
          : row.user_id
            ? `u:${row.user_id}`
            : `a:${row.id}`;
        bucket.participants.add(key);

        // Classement : un meilleur score par participant, 3 premiers.
        if (!tops[quizKey]) tops[quizKey] = [];
        const list = tops[quizKey];
        const existing = list.findIndex((item) => item.name.toLowerCase() === name.toLowerCase());
        const entry = {
          name,
          score: Number(row.score || 0),
          total: Number(row.total || 0),
          elapsedSeconds: Number(row.elapsed_seconds || 0),
        };
        if (existing === -1) {
          if (list.length < 3) list.push(entry);
        } else {
          const current = list[existing];
          const better = entry.score > current.score
            || (entry.score === current.score && entry.elapsedSeconds < current.elapsedSeconds);
          if (better) list[existing] = entry;
        }
        list.sort((a, b) => b.score - a.score || a.elapsedSeconds - b.elapsedSeconds);
      }

      const counts: Record<string, { attempts: number; participants: number; top: unknown[] }> = {};
      Object.keys(buckets).forEach((key) => {
        counts[key] = {
          attempts: buckets[key].attempts,
          participants: buckets[key].participants.size,
          top: (tops[key] || []).slice(0, 3),
        };
      });

      return json({ ok: true, counts });
    }

    if (action === "results") {
      if (!quizId) return json({ error: "Quiz invalide." }, 400);
      const callerId = Number(body.callerId);
      if (!Number.isFinite(callerId) || callerId <= 0) {
        return json({ error: "Identité du créateur requise." }, 401);
      }

      const { data: quiz, error: quizError } = await admin
        .from("zifek_quizzes")
        .select("id, user_id, title")
        .eq("id", quizId)
        .maybeSingle();
      if (quizError) return json({ error: quizError.message }, 500);
      if (!quiz) return json({ error: "Quiz introuvable." }, 404);
      if (Number((quiz as Row).user_id) !== callerId) {
        return json({ error: "Ces réponses appartiennent à un autre créateur." }, 403);
      }

      const { data: attempts, error: attemptsError } = await admin
        .from("zifek_quiz_attempts")
        .select("id, user_id, score, total, elapsed_seconds, finished_reason, answers, participant_name, participant_email, created_at")
        .eq("quiz_id", quizId)
        .order("score", { ascending: false })
        .order("elapsed_seconds", { ascending: true })
        .limit(200);
      if (attemptsError) return json({ error: attemptsError.message }, 500);

      const rows = (attempts || []) as Row[];
      const best = rows.length > 0 ? Number(rows[0].score) : 0;
      const average = rows.length > 0
        ? Math.round((rows.reduce((sum, row) => sum + Number(row.score || 0), 0) / rows.length) * 10) / 10
        : 0;

      return json({
        ok: true,
        quiz: { id: quiz.id, title: quiz.title },
        stats: { attempts: rows.length, best, average },
        attempts: rows.map((row) => ({
          id: row.id,
          userId: row.user_id,
          participantName: row.participant_name || "Visiteur",
          participantEmail: row.participant_email || "",
          score: Number(row.score || 0),
          total: Number(row.total || 0),
          elapsedSeconds: Number(row.elapsed_seconds || 0),
          finishedReason: row.finished_reason || "completed",
          answers: Array.isArray(row.answers) ? row.answers : [],
          createdAt: row.created_at,
        })),
      });
    }

    return json({ error: `Action inconnue : ${action}` }, 400);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Erreur inconnue" }, 500);
  }
});
