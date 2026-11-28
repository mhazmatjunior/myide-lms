-- Run only when existing department data needs to be migrated.
UPDATE public.profiles AS profile
SET departments = ARRAY(
  SELECT DISTINCT CASE department
    WHEN 'Marketing' THEN 'Artificial Intelligence'
    WHEN 'Research' THEN 'Cyber Security'
    WHEN 'Graphics' THEN 'Software Development'
    WHEN 'Video Graphy' THEN 'Software Development'
    ELSE department
  END
  FROM unnest(profile.departments) AS departments(department)
)
WHERE profile.departments && ARRAY['Marketing', 'Research', 'Graphics', 'Video Graphy']::text[];

UPDATE public.courses AS course
SET description = regexp_replace(
  course.description,
  '\[depts:[^]]*\]',
  '[depts:' || (
    SELECT string_agg(mapped_department, ',' ORDER BY first_position)
    FROM (
      SELECT mapped_department, min(position) AS first_position
      FROM (
        SELECT position,
          CASE btrim(department)
            WHEN 'Marketing' THEN 'Artificial Intelligence'
            WHEN 'Research' THEN 'Cyber Security'
            WHEN 'Graphics' THEN 'Software Development'
            WHEN 'Video Graphy' THEN 'Software Development'
            ELSE btrim(department)
          END AS mapped_department
        FROM regexp_split_to_table(
          (regexp_match(course.description, '\[depts:([^]]*)\]'))[1],
          ','
        ) WITH ORDINALITY AS departments(department, position)
      ) AS renamed
      GROUP BY mapped_department
    ) AS deduplicated
  ) || ']'
)
WHERE course.description ~ '\[depts:[^]]*(Marketing|Research|Graphics|Video Graphy)[^]]*\]';
