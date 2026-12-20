-- ============================================================
-- SabiOwl Prep — Optional Staging Seed Expansion for MTH 101
-- Adds 40 published non-verify questions (4 per week across Weeks 1–10)
-- on top of supabase/seed.sql (20 non-verify) to reach the 60-question
-- Full Timed Mock threshold in staging.
-- Idempotent: safe to re-run via ON CONFLICT (fixture_key) DO UPDATE.
-- ============================================================
do $$
declare
  v_course_id uuid;
  v_q_id uuid;
  rec record;
begin
  select id into v_course_id
  from courses
  where code = 'MTH 101'
  limit 1;

  if v_course_id is null then
    raise exception 'MTH 101 course not found. Run supabase/seed.sql first.';
  end if;

  for rec in
    select * from (values
      -- Week 1: Set Theory & Set Operations
      (1, 'mth101_stg_w1_1', 'If A = {1, 2, 3, 4} and B = {3, 4, 5, 6}, what is n(A ∪ B)?', '["A. 4", "B. 5", "C. 6", "D. 8"]'::jsonb, 'C', '$A \cup B = \{1, 2, 3, 4, 5, 6\}$, which has 6 elements.'),
      (1, 'mth101_stg_w1_2', 'How many proper subsets does the set S = {a, b, c, d} have?', '["A. 15", "B. 16", "C. 14", "D. 8"]'::jsonb, 'A', 'Total subsets = $2^4 = 16$; proper subsets exclude $S$ itself, giving $16 - 1 = 15$.'),
      (1, 'mth101_stg_w1_3', 'If U = {1, 2, 3, 4, 5, 6} and A = {2, 4, 6}, what is A''?', '["A. {1, 3, 5}", "B. {2, 4, 6}", "C. {1, 2, 3}", "D. {}"]'::jsonb, 'A', 'The complement $A''$ contains all elements of $U$ not in $A$: $\{1, 3, 5\}$.'),
      (1, 'mth101_stg_w1_4', 'Which expression is equivalent to (A ∪ B)'' by De Morgan''s Law?', '["A. A'' ∪ B''", "B. A'' ∩ B''", "C. A ∩ B''", "D. A'' ∩ B"]'::jsonb, 'B', 'De Morgan''s Law states $(A \cup B)'' = A'' \cap B''$.'),

      -- Week 2: Real Numbers, Linear Inequalities & Polynomials
      (2, 'mth101_stg_w2_1', 'Simplify √72 into simplest surd form.', '["A. 6√2", "B. 8√2", "C. 3√8", "D. 12√2"]'::jsonb, 'A', '$\sqrt{72} = \sqrt{36 \times 2} = 6\sqrt{2}$.'),
      (2, 'mth101_stg_w2_2', 'Solve the inequality -3x + 6 > 15.', '["A. x > -3", "B. x < -3", "C. x > 3", "D. x < 3"]'::jsonb, 'B', '$-3x > 9 \Rightarrow x < -3$ (dividing by $-3$ flips the inequality sign).'),
      (2, 'mth101_stg_w2_3', 'Find the remainder when P(x) = x^3 - 2x + 4 is divided by (x + 1).', '["A. 5", "B. 3", "C. 1", "D. 7"]'::jsonb, 'A', 'By the Remainder Theorem, $P(-1) = (-1)^3 - 2(-1) + 4 = -1 + 2 + 4 = 5$.'),
      (2, 'mth101_stg_w2_4', 'Solve |2x - 1| = 5.', '["A. x = 3 only", "B. x = 3 or x = -2", "C. x = -3 or x = 2", "D. x = 2 or x = -2"]'::jsonb, 'B', '$2x - 1 = 5 \Rightarrow x = 3$, or $2x - 1 = -5 \Rightarrow x = -2$.'),

      -- Week 3: Theory of Quadratic Equations & Radicals
      (3, 'mth101_stg_w3_1', 'If α and β are roots of 2x^2 - 8x + 5 = 0, find α + β.', '["A. -4", "B. 4", "C. 8", "D. 5/2"]'::jsonb, 'B', 'Sum of roots $= -b/a = -(-8)/2 = 4$.'),
      (3, 'mth101_stg_w3_2', 'Form the quadratic equation whose roots are 3 and -5.', '["A. x^2 - 2x - 15 = 0", "B. x^2 + 2x - 15 = 0", "C. x^2 + 2x + 15 = 0", "D. x^2 - 8x - 15 = 0"]'::jsonb, 'B', 'Sum $= -2$, Product $= -15$, so $x^2 - (-2)x + (-15) = x^2 + 2x - 15 = 0$.'),
      (3, 'mth101_stg_w3_3', 'What is the nature of the roots of x^2 + 4x + 5 = 0?', '["A. Two distinct real roots", "B. Equal real roots", "C. Complex conjugate roots", "D. Rational roots"]'::jsonb, 'C', '$\Delta = 4^2 - 4(1)(5) = 16 - 20 = -4 < 0$, so roots are complex conjugates.'),
      (3, 'mth101_stg_w3_4', 'Find the x-coordinate of the vertex of y = 3x^2 - 12x + 7.', '["A. 2", "B. -2", "C. 4", "D. -4"]'::jsonb, 'A', 'Vertex $x = -b/(2a) = 12/(2 \cdot 3) = 2$.'),

      -- Week 4: Mathematical Induction
      (4, 'mth101_stg_w4_1', 'What is the base case value of 1 + 2 + ... + n = n(n + 1)/2 at n = 1?', '["A. 0", "B. 1", "C. 2", "D. 3"]'::jsonb, 'B', 'At $n = 1$, LHS $= 1$ and RHS $= 1(2)/2 = 1$.'),
      (4, 'mth101_stg_w4_2', 'In proving 2^n > n for n ≥ 1, which step assumes 2^k > k?', '["A. Base step", "B. Inductive hypothesis", "C. Algebraic factorization", "D. Contradiction"]'::jsonb, 'B', 'Assuming the statement holds for $n = k$ is the inductive hypothesis.'),
      (4, 'mth101_stg_w4_3', 'Evaluate the sum of the first 10 positive odd integers: 1 + 3 + ... + 19.', '["A. 90", "B. 100", "C. 110", "D. 81"]'::jsonb, 'B', 'The sum of the first $n$ odd integers is $n^2 = 10^2 = 100$.'),
      (4, 'mth101_stg_w4_4', 'For n = 2, what is 1^2 + 2^2 using n(n + 1)(2n + 1)/6?', '["A. 4", "B. 5", "C. 6", "D. 9"]'::jsonb, 'B', '$2(3)(5)/6 = 5$, matching $1 + 4 = 5$.'),

      -- Week 5: Binomial Theorem
      (5, 'mth101_stg_w5_1', 'How many terms are in the expansion of (x + 2y)^7?', '["A. 7", "B. 8", "C. 6", "D. 9"]'::jsonb, 'B', 'An expansion of $(a + b)^n$ has $n + 1 = 8$ terms.'),
      (5, 'mth101_stg_w5_2', 'Find the coefficient of x^2 in the expansion of (1 + 3x)^4.', '["A. 54", "B. 18", "C. 36", "D. 6"]'::jsonb, 'A', '$\binom{4}{2}(3)^2 = 6 \times 9 = 54$.'),
      (5, 'mth101_stg_w5_3', 'What is the constant term in (x + 1/x)^4?', '["A. 4", "B. 6", "C. 1", "D. 12"]'::jsonb, 'B', 'The $x^0$ term occurs at $k = 2$: $\binom{4}{2} = 6$.'),
      (5, 'mth101_stg_w5_4', 'Evaluate C(6, 2).', '["A. 12", "B. 15", "C. 30", "D. 20"]'::jsonb, 'B', '$\binom{6}{2} = \frac{6 \times 5}{2} = 15$.'),

      -- Week 6: Sequences & Series (AP / GP)
      (6, 'mth101_stg_w6_1', 'Find the 8th term of the AP: 5, 9, 13, ...', '["A. 33", "B. 37", "C. 29", "D. 32"]'::jsonb, 'A', '$T_8 = 5 + (8 - 1)(4) = 5 + 28 = 33$.'),
      (6, 'mth101_stg_w6_2', 'Find the sum to infinity of the GP: 12, 6, 3, ...', '["A. 18", "B. 24", "C. 21", "D. 36"]'::jsonb, 'B', '$S_\infty = \frac{a}{1 - r} = \frac{12}{1 - 1/2} = 24$.'),
      (6, 'mth101_stg_w6_3', 'If 2, x, 18 form a geometric progression with x > 0, find x.', '["A. 10", "B. 6", "C. 8", "D. 9"]'::jsonb, 'B', '$x = \sqrt{2 \times 18} = \sqrt{36} = 6$.'),
      (6, 'mth101_stg_w6_4', 'Find the sum of the first 5 terms of the AP with a = 3 and d = 2.', '["A. 30", "B. 35", "C. 25", "D. 40"]'::jsonb, 'B', '$S_5 = \frac{5}{2}[2(3) + 4(2)] = \frac{5}{2}(14) = 35$.'),

      -- Week 7: Trigonometry I (Identities & Angles)
      (7, 'mth101_stg_w7_1', 'Convert 120° to radians.', '["A. π/3", "B. 2π/3", "C. 3π/4", "D. 5π/6"]'::jsonb, 'B', '$120^\circ \times \frac{\pi}{180^\circ} = \frac{2\pi}{3}$.'),
      (7, 'mth101_stg_w7_2', 'If sin θ = 3/5 and θ is acute, find cos θ.', '["A. 4/5", "B. 3/4", "C. 5/4", "D. 2/5"]'::jsonb, 'A', 'Using $\sin^2\theta + \cos^2\theta = 1$, $\cos\theta = \sqrt{1 - 9/25} = 4/5$.'),
      (7, 'mth101_stg_w7_3', 'Evaluate sec^2 θ - tan^2 θ.', '["A. 0", "B. 1", "C. -1", "D. 2"]'::jsonb, 'B', 'The Pythagorean identity gives $1 + \tan^2\theta = \sec^2\theta \Rightarrow \sec^2\theta - \tan^2\theta = 1$.'),
      (7, 'mth101_stg_w7_4', 'What is sin(150°)?', '["A. 1/2", "B. -1/2", "C. √3/2", "D. -√3/2"]'::jsonb, 'A', '$\sin(150^\circ) = \sin(180^\circ - 30^\circ) = \sin(30^\circ) = 1/2$.'),

      -- Week 8: Trigonometry II (Compound Angles & Sine/Cosine Rules)
      (8, 'mth101_stg_w8_1', 'Which formula equals sin(A + B)?', '["A. sin A cos B - cos A sin B", "B. sin A cos B + cos A sin B", "C. cos A cos B - sin A sin B", "D. cos A cos B + sin A sin B"]'::jsonb, 'B', '$\sin(A + B) = \sin A \cos B + \cos A \sin B$.'),
      (8, 'mth101_stg_w8_2', 'If cos θ = 4/5 (acute), find cos(2θ) using 2cos^2 θ - 1.', '["A. 7/25", "B. 24/25", "C. -7/25", "D. 9/25"]'::jsonb, 'A', '$\cos(2\theta) = 2(16/25) - 1 = 32/25 - 25/25 = 7/25$.'),
      (8, 'mth101_stg_w8_3', 'In triangle ABC, a = 6, b = 8, and C = 90°. Find side c.', '["A. 10", "B. 14", "C. 12", "D. √28"]'::jsonb, 'A', 'By Cosine Rule with $\cos 90^\circ = 0$, $c^2 = 6^2 + 8^2 = 100 \Rightarrow c = 10$.'),
      (8, 'mth101_stg_w8_4', 'Simplify 2 sin(15°) cos(15°).', '["A. 1/2", "B. √3/2", "C. 1", "D. √2/2"]'::jsonb, 'A', '$2\sin\theta\cos\theta = \sin(2\theta) = \sin(30^\circ) = 1/2$.'),

      -- Week 9: Circular Measure & Bearings
      (9, 'mth101_stg_w9_1', 'Find the arc length of a circle of radius 6 cm subtended by θ = π/3 rad.', '["A. 2π cm", "B. 3π cm", "C. 6π cm", "D. π cm"]'::jsonb, 'A', '$s = r\theta = 6 \times \frac{\pi}{3} = 2\pi\text{ cm}$.'),
      (9, 'mth101_stg_w9_2', 'Find the area of a sector with r = 4 cm and θ = 1.5 rad.', '["A. 6 cm^2", "B. 12 cm^2", "C. 24 cm^2", "D. 3 cm^2"]'::jsonb, 'B', '$A = \frac{1}{2}r^2\theta = \frac{1}{2}(16)(1.5) = 12\text{ cm}^2$.'),
      (9, 'mth101_stg_w9_3', 'A bearing from A to B is 040°. What is the bearing from B to A?', '["A. 140°", "B. 220°", "C. 320°", "D. 130°"]'::jsonb, 'B', 'Back bearing $= 40^\circ + 180^\circ = 220^\circ$.'),
      (9, 'mth101_stg_w9_4', 'What is the three-figure bearing corresponding to Due West?', '["A. 090°", "B. 180°", "C. 270°", "D. 360°"]'::jsonb, 'C', 'Clockwise from North: East $= 090^\circ$, South $= 180^\circ$, West $= 270^\circ$.'),

      -- Week 10: Complex Numbers
      (10, 'mth101_stg_w10_1', 'Evaluate i^6.', '["A. 1", "B. -1", "C. i", "D. -i"]'::jsonb, 'B', '$i^6 = i^4 \cdot i^2 = 1 \cdot (-1) = -1$.'),
      (10, 'mth101_stg_w10_2', 'Find the conjugate of z = 5 - 3i.', '["A. -5 + 3i", "B. 5 + 3i", "C. -5 - 3i", "D. 3 - 5i"]'::jsonb, 'B', 'The complex conjugate flips the imaginary sign: $\bar{z} = 5 + 3i$.'),
      (10, 'mth101_stg_w10_3', 'Find the modulus |3 - 4i|.', '["A. 7", "B. 5", "C. 1", "D. 25"]'::jsonb, 'B', '$|3 - 4i| = \sqrt{3^2 + (-4)^2} = \sqrt{25} = 5$.'),
      (10, 'mth101_stg_w10_4', 'Simplify (2 + 3i) + (4 - 5i).', '["A. 6 - 2i", "B. 6 + 8i", "C. -2 - 2i", "D. 6 + 2i"]'::jsonb, 'A', 'Add real and imaginary parts separately: $(2 + 4) + (3 - 5)i = 6 - 2i$.')
    ) as t(week_number, fixture_key, stem, options, correct_key, rationale_md)
  loop
    insert into questions (
      course_id, week_number, stem, options,
      is_free_sample, is_verify_only, fixture_key, source_type, is_published
    ) values (
      v_course_id, rec.week_number, rec.stem, rec.options,
      false, false, rec.fixture_key, 'curator_original', true
    )
    on conflict (fixture_key) do update
      set course_id = excluded.course_id,
          week_number = excluded.week_number,
          stem = excluded.stem,
          options = excluded.options,
          is_free_sample = excluded.is_free_sample,
          is_verify_only = excluded.is_verify_only,
          source_type = excluded.source_type,
          is_published = excluded.is_published
    returning id into v_q_id;

    insert into question_answers (question_id, correct_key, rationale_md)
    values (v_q_id, rec.correct_key, rec.rationale_md)
    on conflict (question_id) do update
      set correct_key = excluded.correct_key,
          rationale_md = excluded.rationale_md;
  end loop;
end $$;
