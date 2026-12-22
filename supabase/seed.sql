-- ============================================================
-- SabiOwl Prep V1 — MTH 101 Weeks 1–10 Seed Pack
-- Run AFTER the v3 Schema Migration in Supabase SQL Editor
-- ============================================================
do $$
declare
  v_inst_id   uuid;
  v_course_id uuid;
  v_q_id      uuid;
begin
  -- ------------------------------------------------------------
  -- 1. Catalog Hierarchy (Institution, Departments, Course)
  -- ------------------------------------------------------------
  insert into institutions (name, slug)
  values ('Miva Open University', 'miva')
  on conflict (slug) do update set name = excluded.name
  returning id into v_inst_id;

  insert into departments (institution_id, name, code)
  values
    (v_inst_id, 'Software Engineering', 'SEN'),
    (v_inst_id, 'Computer Science', 'CSC'),
    (v_inst_id, 'Cyber Security', 'CYB'),
    (v_inst_id, 'Data Science', 'DTS'),
    (v_inst_id, 'Information Technology', 'IFT')
  on conflict (institution_id, code) do update set name = excluded.name;

  insert into courses (institution_id, code, title, credit_units, exam_date, last_exam_week, mock_minutes)
  values (v_inst_id, 'MTH 101', 'Elementary Mathematics I', 2, date '2027-04-12', 10, 90)
  on conflict (institution_id, code) do update
    set title = excluded.title,
        credit_units = excluded.credit_units,
        exam_date = excluded.exam_date,
        last_exam_week = excluded.last_exam_week,
        mock_minutes = excluded.mock_minutes
  returning id into v_course_id;

  insert into department_courses (department_id, course_id, level)
  select d.id, v_course_id, 100
  from departments d
  where d.institution_id = v_inst_id
    and d.code in ('SEN', 'CSC', 'CYB', 'DTS', 'IFT')
  on conflict (department_id, course_id) do update
    set level = excluded.level;

  -- Non-destructive idempotent seed: all statements use ON CONFLICT DO UPDATE.
  -- DEV-ONLY RESET (uncomment manually if performing a full local database wipe):
  -- delete from attempts where course_id = v_course_id;
  -- delete from stumble_bounties where course_id = v_course_id;
  -- delete from blueprint_weeks where course_id = v_course_id;
  -- delete from questions where course_id = v_course_id;

  -- ------------------------------------------------------------
  -- 2. Blueprint Weeks 1–10 (Adaptive Depths + Canvas Examples)
  -- ------------------------------------------------------------

  -- WEEK 1: Set Theory & Set Operations (Core 30 · 10 Questions)
  insert into blueprint_weeks (
    course_id, week_number, title,
    core_concept_md, key_principles_json, mild_summary_md, full_summary_md,
    worked_examples_json, weight_pct, difficulty_score, difficulty_responses,
    lecturer_traps_json, is_free_preview, source_type, is_published
  ) values (
    v_course_id, 1, 'Set Theory & Set Operations',
    'A set is a well-defined collection of distinct objects. Guaranteed marks come from mastering four operations (union, intersection, difference, complement), subset counting ($2^n$), and the two-set Inclusion-Exclusion formula.',
    '[
      "Empty set is {} or ∅ (cardinality 0); {0} has 1 element and is NOT empty.",
      "Total subsets of a set with n elements = 2^n (proper subsets = 2^n - 1).",
      "Inclusion-Exclusion: n(A ∪ B) = n(A) + n(B) - n(A ∩ B).",
      "Set difference is order-sensitive: A - B means in A and NOT in B."
    ]'::jsonb,
    'Focus on translating word problems into $n(A \cup B) = n(A) + n(B) - n(A \cap B)$ and distinguishing element membership ($\in$) from subset notation ($\subseteq$). Watch out for subjective descriptions like "good students," which do not form well-defined sets.',
    'Sets can be expressed via **roster listing**, **set-builder notation** (e.g., $\{x : x \in \mathbb{N}, x \le 10\}$), or **semantic description**. Core operations include **Union** ($A \cup B$, all elements in either set without duplicates), **Intersection** ($A \cap B$, shared elements), **Difference** ($A - B$, elements in $A$ excluded from $B$), and **Complement** ($A''$, elements in universal set $U$ outside $A$). De Morgan''s Laws state $(A \cup B)'' = A'' \cap B''$ and $(A \cap B)'' = A'' \cup B''$. Venn diagrams partition two-set problems into four mutually exclusive regions.',
    '[
      {
        "title": "Two-Set Inclusion-Exclusion Word Problem",
        "problem": "In a class of 30 students, 18 like Maths, 15 like English, and 7 like both. How many like at least one subject?",
        "steps": [
          {"step_index": 0, "expression_latex": "n(M) = 18, n(E) = 15, n(M ∩ E) = 7", "explanation_text": "Extract the given cardinalities for each group and their overlap.", "chalk_prompt": null, "trap_note": null},
          {"step_index": 1, "expression_latex": "n(M ∪ E) = n(M) + n(E) - n(M ∩ E)", "explanation_text": "Apply Inclusion-Exclusion so the 7 students who like both are not counted twice.", "chalk_prompt": "Why do we subtract n(M ∩ E) instead of just adding 18 + 15?", "trap_note": null},
          {"step_index": 2, "expression_latex": "n(M ∪ E) = 18 + 15 - 7 = 26", "explanation_text": "26 students like at least one subject (leaving 30 - 26 = 4 liking neither).", "chalk_prompt": null, "trap_note": null}
        ]
      }
    ]'::jsonb,
    16.67, 2.40, 0,
    '[
      {"trap": "Empty Set {0} Trap", "detail": "Choosing {0} as the empty set. Zero is an element; only {} or ∅ is empty."},
      {"trap": "A - B vs. B - A Reversal", "detail": "A - B keeps elements in A that are not in B; reversing order changes the result."},
      {"trap": "Double Counting Intersection", "detail": "Adding n(A) + n(B) without subtracting n(A ∩ B) in word problems."}
    ]'::jsonb,
    true, 'curator_original', true
  )
  on conflict (course_id, week_number) do update
    set title = excluded.title,
        core_concept_md = excluded.core_concept_md,
        key_principles_json = excluded.key_principles_json,
        mild_summary_md = excluded.mild_summary_md,
        full_summary_md = excluded.full_summary_md,
        worked_examples_json = excluded.worked_examples_json,
        weight_pct = excluded.weight_pct,
        difficulty_score = case when blueprint_weeks.difficulty_responses = 0 then excluded.difficulty_score else blueprint_weeks.difficulty_score end,
        lecturer_traps_json = excluded.lecturer_traps_json,
        is_free_preview = excluded.is_free_preview,
        source_type = excluded.source_type,
        is_published = excluded.is_published;

  -- WEEK 2: Real Numbers, Linear Inequalities & Polynomials (5 Questions)
  insert into blueprint_weeks (
    course_id, week_number, title,
    core_concept_md, key_principles_json, mild_summary_md, full_summary_md,
    worked_examples_json, weight_pct, difficulty_score, difficulty_responses,
    lecturer_traps_json, is_free_preview, source_type, is_published
  ) values (
    v_course_id, 2, 'Real Numbers, Linear Inequalities & Polynomials',
    'Classify rational vs. irrational numbers, simplify surds by extracting perfect squares, rationalize denominators, and use the Remainder Theorem ($P(a)$) instead of polynomial long division.',
    '[
      "Rational numbers can be written as p/q (including terminating/repeating decimals and √9 = 3); √2 and π are irrational.",
      "Dividing or multiplying an inequality by a negative number flips the inequality sign.",
      "Remainder Theorem: dividing P(x) by (x - a) leaves remainder P(a).",
      "Absolute value |X| < k means -k < X < k; |X| > k means X < -k or X > k."
    ]'::jsonb,
    'In CBT questions, never waste time on polynomial long division: plug $x = a$ into $P(x)$ for divisor $(x - a)$. For surds, pull out the largest square factor (e.g., $\sqrt{50} = 5\sqrt{2}$) and multiply top and bottom by the radical to rationalize denominators.',
    'Real numbers partition into **rational** ($\mathbb{Q}$) and **irrational** numbers. Linear inequalities follow addition and multiplication rules, with a mandatory sign reversal when multiplying or dividing by a negative constant. Absolute value equations $|ax + b| = c$ yield two solutions when $c > 0$, one when $c = 0$, and none when $c < 0$. Polynomial degree is the highest power of the variable with a non-zero coefficient, and the **Remainder Theorem** evaluates remainders in one substitution step.',
    '[
      {
        "title": "Remainder Theorem Shortcut",
        "problem": "Find the remainder when P(x) = x^2 + 3x + 5 is divided by (x - 1).",
        "steps": [
          {"step_index": 0, "expression_latex": "Set divisor x - 1 = 0 => x = 1", "explanation_text": "Identify the test value a from (x - a).", "chalk_prompt": "If the divisor were (x + 1), what value of x would you substitute?", "trap_note": null},
          {"step_index": 1, "expression_latex": "P(1) = (1)^2 + 3(1) + 5", "explanation_text": "Substitute x = 1 directly into P(x).", "chalk_prompt": null, "trap_note": null},
          {"step_index": 2, "expression_latex": "P(1) = 1 + 3 + 5 = 9", "explanation_text": "The remainder is 9.", "chalk_prompt": null, "trap_note": null}
        ]
      }
    ]'::jsonb,
    8.33, 2.80, 0,
    '[
      {"trap": "Remainder Theorem Sign Flip", "detail": "Substituting x = -a instead of x = +a when dividing by (x - a)."},
      {"trap": "Perfect Square Root Distractor", "detail": "Mistaking √9 or 0.333... for an irrational number simply because it has a radical or infinite digits."}
    ]'::jsonb,
    false, 'curator_original', true
  )
  on conflict (course_id, week_number) do update
    set title = excluded.title,
        core_concept_md = excluded.core_concept_md,
        key_principles_json = excluded.key_principles_json,
        mild_summary_md = excluded.mild_summary_md,
        full_summary_md = excluded.full_summary_md,
        worked_examples_json = excluded.worked_examples_json,
        weight_pct = excluded.weight_pct,
        difficulty_score = case when blueprint_weeks.difficulty_responses = 0 then excluded.difficulty_score else blueprint_weeks.difficulty_score end,
        lecturer_traps_json = excluded.lecturer_traps_json,
        is_free_preview = excluded.is_free_preview,
        source_type = excluded.source_type,
        is_published = excluded.is_published;

  -- WEEK 3: Theory of Quadratic Equations & Radicals (Core 30 · 10 Questions)
  insert into blueprint_weeks (
    course_id, week_number, title,
    core_concept_md, key_principles_json, mild_summary_md, full_summary_md,
    worked_examples_json, weight_pct, difficulty_score, difficulty_responses,
    lecturer_traps_json, is_free_preview, source_type, is_published
  ) values (
    v_course_id, 3, 'Theory of Quadratic Equations & Radicals',
    'You rarely need to solve a quadratic equation in Week 3. Use Vieta''s formulas ($\alpha + \beta = -b/a$, $\alpha\beta = c/a$) and the discriminant ($\Delta = b^2 - 4ac$) to classify roots and build new equations in seconds.',
    '[
      "Sum of roots: α + β = -b/a; Product of roots: αβ = c/a (always divide by a).",
      "Equation from roots: x^2 - (α + β)x + αβ = 0.",
      "Discriminant Δ = b^2 - 4ac: Δ > 0 (two distinct real), Δ = 0 (equal/repeated), Δ < 0 (complex).",
      "Turning point x-coordinate (vertex): x = -b / (2a)."
    ]'::jsonb,
    'Always check whether $a = 1$ before reading $-b$ and $c$. Use symmetric identities like $\alpha^2 + \beta^2 = (\alpha + \beta)^2 - 2\alpha\beta$ instead of finding individual roots, and remember that equal roots mean $\Delta = 0$.',
    'For $ax^2 + bx + c = 0$ ($a \ne 0$), **Vieta''s formulas** link coefficients directly to roots $\alpha$ and $\beta$: $\alpha + \beta = -b/a$ and $\alpha\beta = c/a$. Forming a quadratic from known roots uses $x^2 - (\text{Sum})x + \text{Product} = 0$. The **discriminant** $\Delta = b^2 - 4ac$ determines root nature without solving: positive gives two distinct real roots, zero gives repeated real roots (a perfect square), and negative gives complex conjugate roots. Symmetric expressions evaluate cleanly via $(\alpha + \beta)$ and $\alpha\beta$, while the parabola vertex sits at $x = -b/(2a)$.',
    '[
      {
        "title": "Equal Roots Parameter k",
        "problem": "For what value of k does x^2 + 6x + k = 0 have equal roots?",
        "steps": [
          {"step_index": 0, "expression_latex": "a = 1, b = 6, c = k", "explanation_text": "Identify the quadratic coefficients from standard form.", "chalk_prompt": null, "trap_note": null},
          {"step_index": 1, "expression_latex": "Δ = b^2 - 4ac = 0", "explanation_text": "Equal (repeated) roots occur strictly when the discriminant equals zero.", "chalk_prompt": "What does Δ < 0 tell us about the roots instead?", "trap_note": null},
          {"step_index": 2, "expression_latex": "6^2 - 4(1)(k) = 0 => 36 = 4k => k = 9", "explanation_text": "Solve the linear equation for k.", "chalk_prompt": null, "trap_note": null}
        ]
      }
    ]'::jsonb,
    16.67, 3.50, 0,
    '[
      {"trap": "Forgetting to Divide by a", "detail": "Reading α + β as -b instead of -b/a when a ≠ 1 (e.g., 2x^2 + 3x - 5 = 0)."},
      {"trap": "Sum-Sign Flip When Forming Equations", "detail": "Writing x^2 + (Sum)x + Product = 0 instead of x^2 - (Sum)x + Product = 0."},
      {"trap": "Squaring Negative b", "detail": "Evaluating (-6)^2 as -36 instead of +36 inside b^2 - 4ac."}
    ]'::jsonb,
    false, 'curator_original', true
  )
  on conflict (course_id, week_number) do update
    set title = excluded.title,
        core_concept_md = excluded.core_concept_md,
        key_principles_json = excluded.key_principles_json,
        mild_summary_md = excluded.mild_summary_md,
        full_summary_md = excluded.full_summary_md,
        worked_examples_json = excluded.worked_examples_json,
        weight_pct = excluded.weight_pct,
        difficulty_score = case when blueprint_weeks.difficulty_responses = 0 then excluded.difficulty_score else blueprint_weeks.difficulty_score end,
        lecturer_traps_json = excluded.lecturer_traps_json,
        is_free_preview = excluded.is_free_preview,
        source_type = excluded.source_type,
        is_published = excluded.is_published;

  -- WEEK 4: Solving Quadratic Equations & Extrema (5 Questions)
  insert into blueprint_weeks (
    course_id, week_number, title,
    core_concept_md, key_principles_json, mild_summary_md, full_summary_md,
    worked_examples_json, weight_pct, difficulty_score, difficulty_responses,
    lecturer_traps_json, is_free_preview, source_type, is_published
  ) values (
    v_course_id, 4, 'Solving Quadratic Equations & Extrema',
    'Solve quadratics by factoring, square-root property ($x^2 = k \Rightarrow x = \pm\sqrt{k}$), completing the square, or quadratic formula, and read minimum/maximum values directly from vertex form $y = a(x - h)^2 + k$.',
    '[
      "Difference of two squares: x^2 - a^2 = 0 gives BOTH +a and -a (±a).",
      "Vertex form y = a(x - h)^2 + k has minimum y = k at x = h when a > 0.",
      "Perfect square trinomials (x - r)^2 = 0 yield a repeated root x = r twice.",
      "Zero-product property: if (x - p)(x - q) = 0, then x = p or x = q."
    ]'::jsonb,
    'Every quadratic equation must have two roots (even if repeated). Never drop the negative root when taking square roots in $x^2 - 9 = 0$ or $2x^2 - 8 = 0$. For vertex-form minimum questions, set the squared bracket to zero.',
    'Quadratic equations with no linear term ($ax^2 - c = 0$) solve fastest via the **square root property**, always retaining both positive and negative roots. General trinomials solve via **factorization**, **completing the square** (adding $(b/2a)^2$ after dividing by $a$), or the **quadratic formula** $x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}$. In **vertex form** $y = a(x - h)^2 + k$, because $(x - h)^2 \ge 0$, the minimum value when $a > 0$ is $k$ occurring at $x = h$.',
    '[
      {
        "title": "Vertex Form Minimum Value",
        "problem": "Find the minimum value of y = (x - 3)^2 + 1.",
        "steps": [
          {"step_index": 0, "expression_latex": "(x - 3)^2 \\ge 0\\text{ for all real }x", "explanation_text": "A squared real term can never be negative.", "chalk_prompt": null, "trap_note": null},
          {"step_index": 1, "expression_latex": "Set (x - 3) = 0 => x = 3", "explanation_text": "The minimum occurs where the squared term vanishes.", "chalk_prompt": "Is the question asking for x = 3 or the minimum value y?", "trap_note": null},
          {"step_index": 2, "expression_latex": "y_min = 0^2 + 1 = 1", "explanation_text": "Substitute x = 3 to obtain the minimum value y = 1.", "chalk_prompt": null, "trap_note": null}
        ]
      }
    ]'::jsonb,
    8.33, 2.90, 0,
    '[
      {"trap": "Missing the ± Sign", "detail": "Selecting x = 3 alone for x^2 - 9 = 0 instead of x = ±3."},
      {"trap": "x vs. y at Turning Point", "detail": "Answering x = 3 when the prompt asks for the minimum value of y (which is 1)."}
    ]'::jsonb,
    false, 'curator_original', true
  )
  on conflict (course_id, week_number) do update
    set title = excluded.title,
        core_concept_md = excluded.core_concept_md,
        key_principles_json = excluded.key_principles_json,
        mild_summary_md = excluded.mild_summary_md,
        full_summary_md = excluded.full_summary_md,
        worked_examples_json = excluded.worked_examples_json,
        weight_pct = excluded.weight_pct,
        difficulty_score = case when blueprint_weeks.difficulty_responses = 0 then excluded.difficulty_score else blueprint_weeks.difficulty_score end,
        lecturer_traps_json = excluded.lecturer_traps_json,
        is_free_preview = excluded.is_free_preview,
        source_type = excluded.source_type,
        is_published = excluded.is_published;

  -- WEEK 5: Indices, Exponentials & Logarithms (5 Questions)
  insert into blueprint_weeks (
    course_id, week_number, title,
    core_concept_md, key_principles_json, mild_summary_md, full_summary_md,
    worked_examples_json, weight_pct, difficulty_score, difficulty_responses,
    lecturer_traps_json, is_free_preview, source_type, is_published
  ) values (
    v_course_id, 5, 'Indices, Exponentials & Logarithms',
    'Rewrite numbers to matching bases to solve exponential equations ($2^x = 16 \Rightarrow x = 4$), and convert log addition into multiplication inside a single logarithm ($\log_b M + \log_b N = \log_b(MN)$).',
    '[
      "Index product law: a^x · a^y = a^(x+y); quotient law: a^x / a^y = a^(x-y).",
      "Log definition: y = log_b(x) is equivalent to b^y = x (with log_b(b) = 1, log_b(1) = 0).",
      "Log product law: log_b(M) + log_b(N) = log_b(M × N).",
      "Log power law: log_b(M^k) = k · log_b(M)."
    ]'::jsonb,
    'Spot base-matching opportunities immediately: express $8$, $16$, or $1000$ as powers of $2$ or $10$. Remember that $\log_{10}(2) + \log_{10}(5)$ multiplies $2 \times 5 = 10$ to give $1$, rather than adding $2 + 5$.',
    'Exponential functions $f(x) = b^x$ ($b > 0, b \ne 1$) and logarithmic functions $g(x) = \log_b(x)$ are inverses. Equations with matching bases use the one-to-one property ($b^u = b^v \Rightarrow u = v$); equations without common bases take logarithms of both sides. Key log identities include $\log_b(b^n) = n$, product-to-sum, quotient-to-difference, and power pull-down. Always verify logarithmic arguments stay strictly positive.',
    '[
      {
        "title": "Combining Logs via Product Law",
        "problem": "Simplify log_10(2) + log_10(5).",
        "steps": [
          {"step_index": 0, "expression_latex": "log_10(2) + log_10(5) = log_10(2 * 5)", "explanation_text": "Apply the product law of logarithms because both terms share base 10.", "chalk_prompt": "Why is the result NOT log_10(7)?", "trap_note": null},
          {"step_index": 1, "expression_latex": "= log_10(10)", "explanation_text": "Multiply the arguments inside the logarithm.", "chalk_prompt": null, "trap_note": null},
          {"step_index": 2, "expression_latex": "= 1", "explanation_text": "Since log_b(b) = 1, log_10(10) equals 1.", "chalk_prompt": null, "trap_note": null}
        ]
      }
    ]'::jsonb,
    8.33, 3.40, 0,
    '[
      {"trap": "Adding Log Arguments", "detail": "Computing log(2) + log(5) as log(7) instead of log(2 × 5) = log(10) = 1."},
      {"trap": "Multiplying Exponents in a^x · a^y", "detail": "Writing 3^2 × 3^3 as 3^6 instead of adding exponents to get 3^5."}
    ]'::jsonb,
    false, 'curator_original', true
  )
  on conflict (course_id, week_number) do update
    set title = excluded.title,
        core_concept_md = excluded.core_concept_md,
        key_principles_json = excluded.key_principles_json,
        mild_summary_md = excluded.mild_summary_md,
        full_summary_md = excluded.full_summary_md,
        worked_examples_json = excluded.worked_examples_json,
        weight_pct = excluded.weight_pct,
        difficulty_score = case when blueprint_weeks.difficulty_responses = 0 then excluded.difficulty_score else blueprint_weeks.difficulty_score end,
        lecturer_traps_json = excluded.lecturer_traps_json,
        is_free_preview = excluded.is_free_preview,
        source_type = excluded.source_type,
        is_published = excluded.is_published;

  -- WEEK 6: Arithmetic & Geometric Sequences (High Priority · Part of 15-Q Block)
  insert into blueprint_weeks (
    course_id, week_number, title,
    core_concept_md, key_principles_json, mild_summary_md, full_summary_md,
    worked_examples_json, weight_pct, difficulty_score, difficulty_responses,
    lecturer_traps_json, is_free_preview, source_type, is_published
  ) values (
    v_course_id, 6, 'Arithmetic & Geometric Sequences',
    'Sequences & Series together drive 15 exam questions (25%). First identify whether a list has a constant difference $d = T_2 - T_1$ (AP) or constant ratio $r = T_2 / T_1$ (GP), then apply the exact $n$-th term formula.',
    '[
      "Arithmetic Progression (AP) nth term: T_n = a + (n - 1)d.",
      "Geometric Progression (GP) nth term: T_n = a · r^(n - 1).",
      "Always check T_2 - T_1 vs. T_2 / T_1 before picking a formula.",
      "Difference between two AP terms: T_n - T_p = (n - p)d."
    ]'::jsonb,
    'Don''t confuse $n$-th term ($T_n$) with sum ($S_n$). When given two non-adjacent terms (like the 3rd and 16th), subtract them to isolate $d$ (for AP) or divide them to isolate $r^{n-p}$ (for GP).',
    'An **Arithmetic Sequence** increments by a constant difference $d$, giving explicit formula $T_n = a_1 + (n - 1)d$. A **Geometric Sequence** scales by a constant ratio $r$, giving $T_n = a_1 r^{n-1}$. When an application problem indexes from $a_0$, the exponent or multiplier shifts to $n$ rather than $n - 1$. Mathematical induction (proving base case $P(1)$ and inductive step $P(k) \Rightarrow P(k+1)$) underpins summation identities in the syllabus.',
    '[
      {
        "title": "Finding the 10th Term of an AP",
        "problem": "Find the 10th term of an arithmetic progression with first term a = 2 and common difference d = 3.",
        "steps": [
          {"step_index": 0, "expression_latex": "T_n = a + (n - 1)d", "explanation_text": "Write the explicit nth-term formula for an AP.", "chalk_prompt": null, "trap_note": null},
          {"step_index": 1, "label": "Formula Selection & Index Setup", "expression_latex": "T_10 = 2 + (10 - 1)(3) = 2 + 9(3)", "explanation_text": "Substitute a = 2, d = 3, and n = 10; note the multiplier is n - 1 = 9, not 10.", "chalk_prompt": "Why do we add the common difference nine times to reach the tenth term?", "trap_note": null},
          {"step_index": 2, "expression_latex": "T_10 = 2 + 27 = 29", "explanation_text": "Evaluate multiplication before addition.", "chalk_prompt": null, "trap_note": null}
        ]
      }
    ]'::jsonb,
    12.50, 4.20, 0,
    '[
      {"trap": "Using n Instead of (n - 1)", "detail": "Computing T_10 as a + 10d instead of a + 9d."},
      {"trap": "AP vs. GP Formula Mix-Up", "detail": "Applying a + (n-1)d to a geometric sequence or a·r^(n-1) to an arithmetic sequence."}
    ]'::jsonb,
    false, 'curator_original', true
  )
  on conflict (course_id, week_number) do update
    set title = excluded.title,
        core_concept_md = excluded.core_concept_md,
        key_principles_json = excluded.key_principles_json,
        mild_summary_md = excluded.mild_summary_md,
        full_summary_md = excluded.full_summary_md,
        worked_examples_json = excluded.worked_examples_json,
        weight_pct = excluded.weight_pct,
        difficulty_score = case when blueprint_weeks.difficulty_responses = 0 then excluded.difficulty_score else blueprint_weeks.difficulty_score end,
        lecturer_traps_json = excluded.lecturer_traps_json,
        is_free_preview = excluded.is_free_preview,
        source_type = excluded.source_type,
        is_published = excluded.is_published;

  -- WEEK 7: Arithmetic & Geometric Series and Binomial Theorem (Part of 15-Q Block)
  insert into blueprint_weeks (
    course_id, week_number, title,
    core_concept_md, key_principles_json, mild_summary_md, full_summary_md,
    worked_examples_json, weight_pct, difficulty_score, difficulty_responses,
    lecturer_traps_json, is_free_preview, source_type, is_published
  ) values (
    v_course_id, 7, 'Arithmetic & Geometric Series and Binomial Theorem',
    'Master AP sums ($S_n = \frac{n}{2}[2a + (n-1)d]$), finite GP sums, and GP sum-to-infinity ($S_\infty = \frac{a}{1-r}$). Always verify $|r| < 1$ before applying $S_\infty$.',
    '[
      "AP sum: S_n = (n/2)[2a + (n - 1)d] or (n/2)(first + last).",
      "Finite GP sum: S_n = a(r^n - 1)/(r - 1) or a(1 - r^n)/(1 - r) for r ≠ 1.",
      "Infinite GP sum: S_∞ = a / (1 - r), valid ONLY when |r| < 1.",
      "Binomial general term: T_{r+1} = C(n, r) · a^(n-r) · b^r."
    ]'::jsonb,
    'Use sigma summation rules ($\sum r$, $\sum r^2$) and double-check convergence ($|r| < 1$) on infinite series—if $|r| \ge 1$, the series diverges. For Binomial Theorem, remember the $(r+1)$-th term uses index $r$ (so the 8th term uses $r = 7$).',
    'An **Arithmetic Series** sums AP terms via $S_n = \frac{n}{2}[2a + (n-1)d]$, while a **Geometric Series** sums finite GP terms via $S_n = \frac{a(1 - r^n)}{1 - r}$. When $|r| < 1$, $r^n \to 0$ as $n \to \infty$, yielding $S_\infty = \frac{a}{1 - r}$. **Binomial Theorem** expands $(a + b)^n = \sum_{r=0}^n \binom{n}{r} a^{n-r} b^r$ with $(n+1)$ terms, and extends to negative/fractional powers via $(1 + x)^n$ when $|x| < 1$.',
    '[
      {
        "title": "Sum to Infinity of a Convergent GP",
        "problem": "Find the sum to infinity of the geometric series with a = 8 and r = 1/2.",
        "steps": [
          {"step_index": 0, "expression_latex": "|r| = |1/2| = 0.5 < 1", "explanation_text": "Verify the convergence condition |r| < 1 before using the infinite sum formula.", "chalk_prompt": "What would happen if r = 2 instead of 1/2?", "trap_note": null},
          {"step_index": 1, "expression_latex": "S_∞ = a / (1 - r) = 8 / (1 - 0.5)", "explanation_text": "Substitute a = 8 and r = 0.5.", "chalk_prompt": null, "trap_note": null},
          {"step_index": 2, "expression_latex": "S_∞ = 8 / 0.5 = 16", "explanation_text": "Dividing by 0.5 doubles the numerator to 16.", "chalk_prompt": null, "trap_note": null}
        ]
      }
    ]'::jsonb,
    12.50, 4.40, 0,
    '[
      {"trap": "Divergent Infinite Series Trap", "detail": "Plugging r >= 1 into a/(1 - r) instead of recognizing the series diverges."},
      {"trap": "Binomial Term Index Off-by-One", "detail": "Using r = 8 instead of r = 7 when asked for the 8th term T_{r+1}."}
    ]'::jsonb,
    false, 'curator_original', true
  )
  on conflict (course_id, week_number) do update
    set title = excluded.title,
        core_concept_md = excluded.core_concept_md,
        key_principles_json = excluded.key_principles_json,
        mild_summary_md = excluded.mild_summary_md,
        full_summary_md = excluded.full_summary_md,
        worked_examples_json = excluded.worked_examples_json,
        weight_pct = excluded.weight_pct,
        difficulty_score = case when blueprint_weeks.difficulty_responses = 0 then excluded.difficulty_score else blueprint_weeks.difficulty_score end,
        lecturer_traps_json = excluded.lecturer_traps_json,
        is_free_preview = excluded.is_free_preview,
        source_type = excluded.source_type,
        is_published = excluded.is_published;

  -- WEEK 8: Trigonometric Ratios & Reference Angles (Supplementary)
  insert into blueprint_weeks (
    course_id, week_number, title,
    core_concept_md, key_principles_json, mild_summary_md, full_summary_md,
    worked_examples_json, weight_pct, difficulty_score, difficulty_responses,
    lecturer_traps_json, is_free_preview, source_type, is_published
  ) values (
    v_course_id, 8, 'Trigonometric Ratios & Reference Angles',
    'Supplementary syllabus module: convert degrees to radians ($\times \pi/180$), recall exact ratios for $30^\circ, 45^\circ, 60^\circ$, and determine signs by quadrant.',
    '[
      "180° = π radians; convert degrees to radians by multiplying by π/180.",
      "SOH-CAH-TOA defines sin, cos, tan; reciprocals are csc, sec, cot.",
      "Reference angle θ'' is always acute (between 0 and π/2) to the horizontal x-axis.",
      "Pythagorean identity: cos^2(α) + sin^2(α) = 1."
    ]'::jsonb,
    'Keep this week light if you are on a tight study budget (0 allocated questions in the 60-question revision blueprint), but memorize the special angles ($30^\circ, 45^\circ, 60^\circ$) because degree-to-radian conversion also appears in Week 10 Complex Numbers.',
    'Trigonometric functions extend from right-triangle ratios to any angle on the **unit circle**, where $x = \cos \alpha$ and $y = \sin \alpha$. Signs follow the quadrant of $(x, y)$: Quadrant I $(+,+)$, Quadrant II $(-,+)$, Quadrant III $(-,-)$, Quadrant IV $(+,-)$. Standard exact values for $\pi/6$, $\pi/4$, and $\pi/3$ derive from $30^\circ\text{--}60^\circ\text{--}90^\circ$ and $45^\circ\text{--}45^\circ\text{--}90^\circ$ triangles.',
    '[
      {
        "title": "Evaluating Sine & Cosine via Reference Angle",
        "problem": "Find cos(210°) and sin(210°).",
        "steps": [
          {"step_index": 0, "expression_latex": "210° is in Quadrant III; θ'' = 210° - 180° = 30°", "explanation_text": "Locate the quadrant and acute angle to the horizontal axis.", "chalk_prompt": null, "trap_note": null},
          {"step_index": 1, "expression_latex": "cos(30°) = √3/2, sin(30°) = 1/2", "explanation_text": "Evaluate the ratios for the 30° reference angle.", "chalk_prompt": "What are the signs of x and y in Quadrant III?", "trap_note": null},
          {"step_index": 2, "expression_latex": "cos(210°) = -√3/2, sin(210°) = -1/2", "explanation_text": "Apply negative signs for both cosine and sine in Quadrant III.", "chalk_prompt": null, "trap_note": null}
        ]
      }
    ]'::jsonb,
    0.00, 3.60, 0,
    '[
      {"trap": "Measuring Reference Angle to Y-Axis", "detail": "Always measure the reference angle to the horizontal x-axis, never the vertical y-axis."}
    ]'::jsonb,
    false, 'curator_original', true
  )
  on conflict (course_id, week_number) do update
    set title = excluded.title,
        core_concept_md = excluded.core_concept_md,
        key_principles_json = excluded.key_principles_json,
        mild_summary_md = excluded.mild_summary_md,
        full_summary_md = excluded.full_summary_md,
        worked_examples_json = excluded.worked_examples_json,
        weight_pct = excluded.weight_pct,
        difficulty_score = case when blueprint_weeks.difficulty_responses = 0 then excluded.difficulty_score else blueprint_weeks.difficulty_score end,
        lecturer_traps_json = excluded.lecturer_traps_json,
        is_free_preview = excluded.is_free_preview,
        source_type = excluded.source_type,
        is_published = excluded.is_published;

  -- WEEK 9: Trigonometric Identities & Equations (Supplementary)
  insert into blueprint_weeks (
    course_id, week_number, title,
    core_concept_md, key_principles_json, mild_summary_md, full_summary_md,
    worked_examples_json, weight_pct, difficulty_score, difficulty_responses,
    lecturer_traps_json, is_free_preview, source_type, is_published
  ) values (
    v_course_id, 9, 'Trigonometric Identities & Equations',
    'Supplementary syllabus module: apply sum/difference and double-angle identities ($\sin 2\alpha = 2\sin\alpha\cos\alpha$), and check $[0, 2\pi)$ domain bounds when solving trig equations.',
    '[
      "cos(α ± β) = cos α cos β ∓ sin α sin β; sin(α ± β) = sin α cos β ± cos α sin β.",
      "Double angle: sin(2α) = 2 sin α cos α; cos(2α) = cos^2 α - sin^2 α = 2cos^2 α - 1.",
      "Factor quadratic-form trig equations via u-substitution (e.g., u = sin α).",
      "Discard impossible solutions outside [-1, 1] for sin and cos."
    ]'::jsonb,
    'Like Week 8, this is supplementary to the 60-question revision blueprint. Focus only on checking $[-1, 1]$ range limits when factoring quadratic-form trig equations.',
    'Sum and difference identities evaluate non-standard angles such as $\pi/12 = \pi/3 - \pi/4$. Setting $\alpha = \beta$ produces the **double-angle** and **half-angle power-reduction** formulas. Trigonometric equations over $[0, 2\pi)$ are solved by algebraic factoring or identity substitution, then checking all valid quadrants while rejecting impossible roots like $\sin \alpha = 3/2$.',
    '[
      {
        "title": "Quadratic-Form Trig Equation",
        "problem": "Solve 2 sin^2(α) - 5 sin(α) + 3 = 0 for 0 <= α < 2π.",
        "steps": [
          {"step_index": 0, "expression_latex": "Let u = sin(α) => 2u^2 - 5u + 3 = 0", "explanation_text": "Substitute u = sin(α) to reveal a standard quadratic.", "chalk_prompt": null, "trap_note": null},
          {"step_index": 1, "expression_latex": "(2u - 3)(u - 1) = 0 => u = 3/2 or u = 1", "explanation_text": "Factor the quadratic into two linear roots.", "chalk_prompt": "Why must we reject u = 3/2?", "trap_note": null},
          {"step_index": 2, "expression_latex": "sin(α) = 1 => α = π/2", "explanation_text": "Discard sin(α) = 3/2 since |sin(α)| <= 1, leaving α = π/2.", "chalk_prompt": null, "trap_note": null}
        ]
      }
    ]'::jsonb,
    0.00, 3.90, 0,
    '[
      {"trap": "Keeping Out-of-Range Roots", "detail": "Accepting sin(α) = 3/2 or cos(θ) = -2 instead of discarding values outside [-1, 1]."}
    ]'::jsonb,
    false, 'curator_original', true
  )
  on conflict (course_id, week_number) do update
    set title = excluded.title,
        core_concept_md = excluded.core_concept_md,
        key_principles_json = excluded.key_principles_json,
        mild_summary_md = excluded.mild_summary_md,
        full_summary_md = excluded.full_summary_md,
        worked_examples_json = excluded.worked_examples_json,
        weight_pct = excluded.weight_pct,
        difficulty_score = case when blueprint_weeks.difficulty_responses = 0 then excluded.difficulty_score else blueprint_weeks.difficulty_score end,
        lecturer_traps_json = excluded.lecturer_traps_json,
        is_free_preview = excluded.is_free_preview,
        source_type = excluded.source_type,
        is_published = excluded.is_published;

  -- WEEK 10: Complex Numbers, Argand Diagram & De Moivre's Theorem (Core 30 · 10 Questions)
  insert into blueprint_weeks (
    course_id, week_number, title,
    core_concept_md, key_principles_json, mild_summary_md, full_summary_md,
    worked_examples_json, weight_pct, difficulty_score, difficulty_responses,
    lecturer_traps_json, is_free_preview, source_type, is_published
  ) values (
    v_course_id, 10, 'Complex Numbers, Argand Diagram & De Moivre''s Theorem',
    'Core 30 pillar (10 exam questions) often missed because it sits late in the semester. Master $i^2 = -1$, FOIL multiplication, conjugates ($a - bi$), modulus $\sqrt{a^2 + b^2}$, and principal argument $\theta$ in radians.',
    '[
      "Powers of i: i^2 = -1, i^3 = -i, i^4 = 1.",
      "Conjugate of a + bi is a - bi (flip ONLY the imaginary sign).",
      "Modulus |a + bi| = √(a^2 + b^2); Principal argument θ checked by Argand quadrant.",
      "x^2 + c = 0 (c > 0) has two purely imaginary roots: x = ±i√c."
    ]'::jsonb,
    'Watch the double-negative trap when expanding $(2 + i)(3 - i)$: $-i^2$ becomes $-(-1) = +1$, not $-1$. Always plot $(a, b)$ on the Argand plane before computing $\tan^{-1}(b/a)$, then multiply degrees by $\pi/180$ for radians.',
    'A complex number $z = a + bi$ has real part $a$ and imaginary part $b$, plotted at $(a, b)$ on the **Argand diagram**. Addition and subtraction operate component-wise, multiplication uses FOIL with $i^2 = -1$, and division multiplies top and bottom by the conjugate $a - bi$. In polar form $z = r(\cos \theta + i \sin \theta)$, **De Moivre''s Theorem** states $z^n = r^n(\cos n\theta + i \sin n\theta)$, enabling rapid powers and $n$-th roots.',
    '[
      {
        "title": "FOIL Multiplication & i^2 Double-Negative Trap",
        "problem": "Multiply (2 + i)(3 - i).",
        "steps": [
          {"step_index": 0, "expression_latex": "2(3) + 2(-i) + i(3) + i(-i)", "explanation_text": "Expand using FOIL term by term.", "chalk_prompt": null, "trap_note": null},
          {"step_index": 1, "expression_latex": "6 - 2i + 3i - i^2 = 6 + i - (-1)", "explanation_text": "Combine imaginary terms and substitute i^2 = -1 carefully.", "chalk_prompt": "Why does -i^2 become +1 instead of -1?", "trap_note": null},
          {"step_index": 2, "expression_latex": "6 + 1 + i = 7 + i", "explanation_text": "Add the real parts 6 + 1 to get 7 + i.", "chalk_prompt": null, "trap_note": null}
        ]
      }
    ]'::jsonb,
    16.67, 4.10, 0,
    '[
      {"trap": "i^2 = -1 Double-Negative Trap", "detail": "Evaluating -i^2 as -1 instead of -(-1) = +1, yielding 5 + i instead of 7 + i."},
      {"trap": "Flipping the Real Part in Conjugate", "detail": "Writing the conjugate of -4 + 7i as 4 - 7i instead of -4 - 7i."},
      {"trap": "Argand Quadrant Blindness", "detail": "Using tan^-1(b/a) without adjusting for Quadrants II, III, or IV."}
    ]'::jsonb,
    false, 'curator_original', true
  )
  on conflict (course_id, week_number) do update
    set title = excluded.title,
        core_concept_md = excluded.core_concept_md,
        key_principles_json = excluded.key_principles_json,
        mild_summary_md = excluded.mild_summary_md,
        full_summary_md = excluded.full_summary_md,
        worked_examples_json = excluded.worked_examples_json,
        weight_pct = excluded.weight_pct,
        difficulty_score = case when blueprint_weeks.difficulty_responses = 0 then excluded.difficulty_score else blueprint_weeks.difficulty_score end,
        lecturer_traps_json = excluded.lecturer_traps_json,
        is_free_preview = excluded.is_free_preview,
        source_type = excluded.source_type,
        is_published = excluded.is_published;

  -- ------------------------------------------------------------
  -- 3. Starter CBT Question Bank (20 Questions; 10 Free Sample)
  -- ------------------------------------------------------------

  -- Q1 (Week 1 · Free Sample)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 1,
    'Given A = {1, 2, 3, 4} and B = {3, 4, 5, 6}, what is A - B?',
    '["A. {1, 2, 3, 4, 5, 6}", "B. {3, 4}", "C. {1, 2}", "D. {5, 6}"]'::jsonb,
    true, 'mth101_w1_q1', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'C', '**A - B** contains elements in A that are not in B. Removing 3 and 4 leaves **{1, 2}**. (Option D is B - A.)')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q2 (Week 1 · Free Sample)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 1,
    'Which of the following represents the empty set?',
    '["A. {0}", "B. {∅}", "C. {}", "D. {1}"]'::jsonb,
    true, 'mth101_w1_q2', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'C', 'The empty set has **zero elements** (`{}` or `∅`). Both `{0}` and `{∅}` contain 1 element.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q3 (Week 1)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 1,
    'In a survey of 40 students, 24 take Python, 19 take Statistics, and 9 take both. How many students take at least one of the two subjects?',
    '["A. 34", "B. 43", "C. 31", "D. 6"]'::jsonb,
    false, 'mth101_w1_q3', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'A', 'By Inclusion-Exclusion, $n(P \cup S) = 24 + 19 - 9 = 34$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q4 (Week 1)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 1,
    'How many total subsets does a set with 3 elements have?',
    '["A. 3", "B. 6", "C. 7", "D. 8"]'::jsonb,
    false, 'mth101_w1_q4', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'D', 'The power set of a set with $n$ elements has $2^n$ subsets: $2^3 = 8$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q5 (Week 2 · Free Sample)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 2,
    'Find the remainder when P(x) = x^2 + 4x - 3 is divided by (x - 2).',
    '["A. -7", "B. 5", "C. 9", "D. 13"]'::jsonb,
    true, 'mth101_w2_q5', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'C', 'By the Remainder Theorem, substitute $x = 2$: $P(2) = 2^2 + 4(2) - 3 = 9$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q6 (Week 2)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 2,
    'Which of the following numbers is irrational?',
    '["A. 1/2", "B. √2", "C. √9", "D. 0.333..."]'::jsonb,
    false, 'mth101_w2_q6', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'B', '$1/2$, $\sqrt{9} = 3$, and $0.333\dots = 1/3$ are all rational fractions. Only $\sqrt{2}$ cannot be written as $p/q$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q7 (Week 3 · Free Sample)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 3,
    'Find the sum of the roots of x^2 - 7x + 10 = 0.',
    '["A. -7", "B. 10", "C. 7", "D. -10"]'::jsonb,
    true, 'mth101_w3_q7', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'C', 'Using Vieta''s formula, $\alpha + \beta = -b/a = -(-7)/1 = 7$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q8 (Week 3 · Free Sample)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 3,
    'For what value of k does x^2 + 8x + k = 0 have equal roots?',
    '["A. 4", "B. 8", "C. 16", "D. 64"]'::jsonb,
    true, 'mth101_w3_q8', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'C', 'Equal roots require $\Delta = b^2 - 4ac = 0 \Rightarrow 8^2 - 4(1)(k) = 0 \Rightarrow k = 16$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q9 (Week 3)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 3,
    'Find the product of the roots of 2x^2 + 5x + 3 = 0.',
    '["A. 3/2", "B. -5/2", "C. 3", "D. -3/2"]'::jsonb,
    false, 'mth101_w3_q9', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'A', 'Product of roots $\alpha\beta = c/a = 3/2$. Always divide by $a = 2$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q10 (Week 3)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 3,
    'Determine the nature of the roots of x^2 + x + 1 = 0.',
    '["A. Two distinct real roots", "B. Equal real roots", "C. No real roots (complex)", "D. One rational root"]'::jsonb,
    false, 'mth101_w3_q10', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'C', '$\Delta = 1^2 - 4(1)(1) = -3 < 0$, so there are no real roots (two complex conjugates).')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q11 (Week 4 · Free Sample)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 4,
    'Solve x^2 - 9 = 0.',
    '["A. x = 3 only", "B. x = -3 only", "C. x = ±3", "D. x = ±9"]'::jsonb,
    true, 'mth101_w4_q11', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'C', 'Factoring $(x - 3)(x + 3) = 0$ yields both $+3$ and $-3$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q12 (Week 4)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 4,
    'Find the minimum value of y = (x - 5)^2 + 4.',
    '["A. 5", "B. 4", "C. 0", "D. -5"]'::jsonb,
    false, 'mth101_w4_q12', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'B', 'Since $(x - 5)^2 \ge 0$, the minimum value occurs at $x = 5$, giving $y = 4$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q13 (Week 5 · Free Sample)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 5,
    'Simplify log_10(4) + log_10(25).',
    '["A. log_10(29)", "B. 100", "C. 1", "D. 2"]'::jsonb,
    true, 'mth101_w5_q13', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'D', 'By the product law, $\log_{10}(4) + \log_{10}(25) = \log_{10}(4 \times 25) = \log_{10}(100) = 2$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q14 (Week 5)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 5,
    'Evaluate log_2(8).',
    '["A. 2", "B. 4", "C. 3", "D. 8"]'::jsonb,
    false, 'mth101_w5_q14', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'C', 'Since $8 = 2^3$, $\log_2(2^3) = 3$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q15 (Week 6 · Free Sample)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 6,
    'Find the 10th term of an arithmetic progression with first term a = 2 and common difference d = 3.',
    '["A. 32", "B. 29", "C. 30", "D. 27"]'::jsonb,
    true, 'mth101_w6_demo_ap_item_1', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        fixture_key = excluded.fixture_key,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'B', '$T_{10} = a + (10 - 1)d = 2 + 9(3) = 29$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q16 (Week 7 · Free Sample)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 7,
    'Find the sum to infinity of a geometric series with first term a = 12 and common ratio r = 1/3.',
    '["A. 4", "B. 12", "C. 18", "D. Diverges"]'::jsonb,
    true, 'mth101_w7_q16', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'C', 'Since $|r| = 1/3 < 1$, $S_\infty = \frac{12}{1 - 1/3} = 18$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q17 (Week 7)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 7,
    'Find the sum of the first 10 terms of the arithmetic progression 2, 5, 8, 11, ...',
    '["A. 145", "B. 155", "C. 165", "D. 150"]'::jsonb,
    false, 'mth101_w7_q17', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'B', 'With $a = 2, d = 3, n = 10$, $S_{10} = \frac{10}{2}[2(2) + 9(3)] = 5(31) = 155$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q18 (Week 10 · Free Sample)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 10,
    'Multiply and simplify (3 + i)(4 - i).',
    '["A. 11 + i", "B. 13 + i", "C. 13 - i", "D. 11 - i"]'::jsonb,
    true, 'mth101_w10_q18', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'B', '$(3+i)(4-i) = 12 - 3i + 4i - i^2 = 12 + i - (-1) = 13 + i$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q19 (Week 10)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 10,
    'Find the complex conjugate of 4 - 7i.',
    '["A. -4 + 7i", "B. -4 - 7i", "C. 4 + 7i", "D. 7 - 4i"]'::jsonb,
    false, 'mth101_w10_q19', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'C', 'Flip only the sign of the imaginary part: $4 + 7i$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- Q20 (Week 10)
  insert into questions (course_id, week_number, stem, options, is_free_sample, fixture_key, source_type, is_published)
  values (v_course_id, 10,
    'Find the principal argument of z = 1 + i in radians.',
    '["A. π/4", "B. π/2", "C. 3π/4", "D. π/6"]'::jsonb,
    false, 'mth101_w10_q20', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'A', 'Point $(1, 1)$ lies in Quadrant I with $\theta = \tan^{-1}(1/1) = 45^\circ = \pi/4$ radians.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- ------------------------------------------------------------
  -- 3b. Reserved Verify Step Follow-Up Questions (is_verify_only = true)
  -- ------------------------------------------------------------

  -- V1 (Week 6, Step 1 · Core Demo Verify Item)
  insert into questions (course_id, week_number, stem, options, is_free_sample, is_verify_only, verify_week, verify_step_index, fixture_key, source_type, is_published)
  values (v_course_id, 6,
    'An arithmetic progression starts at 4 and increases by 3 each time. What is its eighth term?',
    '["A. 28", "B. 25", "C. 24", "D. 21"]'::jsonb,
    false, true, 6, 1, 'mth101_w6_s1_verify_1', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        is_verify_only = excluded.is_verify_only,
        verify_week = excluded.verify_week,
        verify_step_index = excluded.verify_step_index,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'B', 'Correct. There are seven jumps from the first term to the eighth ($8 - 1 = 7$), so $4 + 7 \times 3 = 25$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- V2 (Week 6, Step 1 · Retry Verify Item)
  insert into questions (course_id, week_number, stem, options, is_free_sample, is_verify_only, verify_week, verify_step_index, fixture_key, source_type, is_published)
  values (v_course_id, 6,
    'An arithmetic progression starts at 7 and increases by 5 each time. What is its sixth term?',
    '["A. 37", "B. 32", "C. 30", "D. 27"]'::jsonb,
    false, true, 6, 1, 'mth101_w6_s1_verify_2', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        is_verify_only = excluded.is_verify_only,
        verify_week = excluded.verify_week,
        verify_step_index = excluded.verify_step_index,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'B', 'Correct. Moving from the first term to the sixth takes $6 - 1 = 5$ jumps, so $7 + 5 \times 5 = 32$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- V3 (Week 1, Step 1)
  insert into questions (course_id, week_number, stem, options, is_free_sample, is_verify_only, verify_week, verify_step_index, fixture_key, source_type, is_published)
  values (v_course_id, 1,
    'In a group of 50 students, 31 take Physics, 24 take Chemistry, and 11 take both. How many take at least one of the two subjects?',
    '["A. 44", "B. 55", "C. 33", "D. 6"]'::jsonb,
    false, true, 1, 1, 'mth101_w1_s1_verify_1', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        is_verify_only = excluded.is_verify_only,
        verify_week = excluded.verify_week,
        verify_step_index = excluded.verify_step_index,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'A', 'By Inclusion-Exclusion, subtract the overlap once: $31 + 24 - 11 = 44$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- V4 (Week 3, Step 1)
  insert into questions (course_id, week_number, stem, options, is_free_sample, is_verify_only, verify_week, verify_step_index, fixture_key, source_type, is_published)
  values (v_course_id, 3,
    'For what value of k does x^2 - 10x + k = 0 have repeated (equal) real roots?',
    '["A. 5", "B. 10", "C. 25", "D. -25"]'::jsonb,
    false, true, 3, 1, 'mth101_w3_s1_verify_1', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        is_verify_only = excluded.is_verify_only,
        verify_week = excluded.verify_week,
        verify_step_index = excluded.verify_step_index,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'C', 'Repeated roots require $\Delta = b^2 - 4ac = (-10)^2 - 4(1)(k) = 0 \Rightarrow 100 = 4k \Rightarrow k = 25$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- V5 (Week 10, Step 1)
  insert into questions (course_id, week_number, stem, options, is_free_sample, is_verify_only, verify_week, verify_step_index, fixture_key, source_type, is_published)
  values (v_course_id, 10,
    'Multiply and simplify (4 + i)(2 - i).',
    '["A. 7 - 2i", "B. 9 - 2i", "C. 9 + 2i", "D. 7 + 2i"]'::jsonb,
    false, true, 10, 1, 'mth101_w10_s1_verify_1', 'curator_original', true)
  on conflict (fixture_key) do update
    set course_id = excluded.course_id,
        week_number = excluded.week_number,
        stem = excluded.stem,
        options = excluded.options,
        is_free_sample = excluded.is_free_sample,
        is_verify_only = excluded.is_verify_only,
        verify_week = excluded.verify_week,
        verify_step_index = excluded.verify_step_index,
        source_type = excluded.source_type,
        is_published = excluded.is_published
  returning id into v_q_id;
  insert into question_answers (question_id, correct_key, rationale_md)
  values (v_q_id, 'B', '$(4 + i)(2 - i) = 8 - 4i + 2i - i^2 = 8 - 2i - (-1) = 9 - 2i$.')
  on conflict (question_id) do update set correct_key = excluded.correct_key, rationale_md = excluded.rationale_md;

  -- ------------------------------------------------------------
  -- 4. Initial Stumble Bounties (Judge-Testable Canvas Demo; pre-seeded approved notes have reviewed_by = null and render as "Curated Sample Note" until live Admin approval via approve_stumble_bounty)
  -- ------------------------------------------------------------
  insert into stumble_bounties (course_id, week_number, example_index, step_index, stumble_count, status, moderation_status, reviewed_at, aha_translation_md)
  values
    (v_course_id, 10, 0, 1, 24, 'resolved', 'approved', now(),
     'Think of $-i^2$ as **subtracting negative one**. You owe $-1$, and subtracting a debt adds $+1$ to your real part ($6 + 1 = 7$).'),
    (v_course_id, 3, 0, 1, 19, 'open', 'pending', null, null),
    (v_course_id, 6, 0, 1, 15, 'resolved', 'approved', now(),
     'Think of fence posts: 10 posts only have 9 gaps between them. Because the 1st term is already in position one, moving to the 10th term takes 9 jumps—always compute $(n - 1)$ before multiplying by $d$.'),
    (v_course_id, 1, 0, 1, 11, 'resolved', 'approved', now(),
     'The 7 students who like both subjects are sitting inside **both** circles—subtracting 7 removes the double-count.')
  on conflict (course_id, week_number, example_index, step_index) do update
    set stumble_count = case
          when exists (
            select 1 from public.stumble_pins pin
            join auth.users student on student.id = pin.user_id
            where pin.course_id = stumble_bounties.course_id
              and pin.week_number = stumble_bounties.week_number
              and pin.example_index = stumble_bounties.example_index
              and pin.step_index = stumble_bounties.step_index
              and coalesce(student.is_anonymous, false) = false
          ) then (
            select count(distinct pin.user_id)::integer from public.stumble_pins pin
            join auth.users student on student.id = pin.user_id
            where pin.course_id = stumble_bounties.course_id
              and pin.week_number = stumble_bounties.week_number
              and pin.example_index = stumble_bounties.example_index
              and pin.step_index = stumble_bounties.step_index
              and coalesce(student.is_anonymous, false) = false
          )
          else greatest(stumble_bounties.stumble_count, excluded.stumble_count)
        end,
        status = excluded.status,
        moderation_status = excluded.moderation_status,
        reviewed_at = excluded.reviewed_at,
        aha_translation_md = excluded.aha_translation_md
    where stumble_bounties.reviewed_by is null and stumble_bounties.resolved_by is null;
end $$;

-- Cold-start matrix values. Kept separate from graded attempts and safe to re-run.
update public.blueprint_weeks bw
set illustrative_cbt_failure_rate_pct = sample.failure_pct
from public.courses c
join public.institutions i on i.id = c.institution_id
join (values
  (1, 22.0::numeric), (2, 36.5), (3, 62.0), (4, 59.0), (5, 27.5),
  (6, 56.0), (7, 68.0), (8, 37.5), (9, 45.5), (10, 78.0)
) as sample(week_number, failure_pct) on true
where bw.course_id = c.id
  and bw.week_number = sample.week_number
  and c.code = 'MTH 101'
  and i.slug = 'miva';
