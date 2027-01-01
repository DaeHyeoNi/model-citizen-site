import { defineCollection, reference } from 'astro:content';
import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';

const both = z.object({ ko: z.string().min(1), en: z.string().min(1) });

/**
 * 화면 자료. 이미지 한 장마다 설명 파일 하나를 둔다.
 * 권리와 내용 확인을 마친 자료(reviewed: true)만 스키마를 통과한다.
 */
const media = defineCollection({
  loader: glob({ base: './src/content/media', pattern: '*.yaml' }),
  schema: ({ image }) =>
    z.object({
      image: image(),
      alt: both,
      caption: both,
      /** gameplay: 플레이를 녹화한 화면, engine: 시각이나 카메라를 맞춰 놓고 게임 안에서 찍은 화면, concept: 콘셉트 이미지 */
      kind: z.enum(['gameplay', 'engine', 'concept']),
      reviewed: z.literal(true),
      /** 화면 페이지에 싣는 순서. 없으면 글이나 비교 자료에서만 쓴다. */
      gallery: z.number().int().optional(),
      /** 보도 자료로 내려받게 할지 여부 */
      press: z.boolean().default(false),
      /** 화면이 잘릴 때 남길 자리. CSS object-position 값 */
      focus: z.string().optional(),
    }),
});

/** 시간이 빠르게 흐르는 무음 영상. 파일은 src/assets/video/<id>.mp4와 <id>-small.mp4다. */
const timelapses = defineCollection({
  loader: glob({ base: './src/content/timelapses', pattern: '*.yaml' }),
  schema: z.object({
    /** 재생하기 전에 보이는 화면. 영상의 첫 장면을 쓰면 재생이 시작될 때 튀지 않는다. */
    poster: reference('media'),
    alt: both,
    /** 시간표. [영상의 초, 게임 속 시각]을 차례로 적는다. 뜻은 src/lib/clock.ts에 있다. */
    clock: z
      .array(z.tuple([z.number().min(0), z.number().min(0)]))
      .min(2)
      .refine((points) => points[0]?.[0] === 0, '첫 초는 0이어야 합니다.')
      .refine((points) => points.every(([second, hour], i) => i === 0 || (second > points[i - 1][0] && hour > points[i - 1][1])), '초와 시각은 늘기만 해야 합니다.'),
    reviewed: z.literal(true),
  }),
});

const wide = z.tuple([z.number(), z.number()]);
const box = z.tuple([z.number(), z.number(), z.number()]);
const shapes = <T extends z.ZodType>(value: T) => z.object({ wide: value, tall: value });

/** 홈의 장면. 게임 화면에서 뗀 층을 겹쳐 만든 키 아트이고, 자리는 모두 그림에 대한 백분율이다. */
const scenes = defineCollection({
  loader: glob({ base: './src/content/scenes', pattern: '*.yaml' }),
  schema: ({ image }) => {
    const pair = shapes(image());
    return z.object({
      order: z.number(),
      /** 바닥에 칠한 말 */
      word: both.optional(),
      alt: both,
      plate: pair,
      ink: z.object({ ko: pair, en: pair }).optional(),
      inkFrom: z.enum(['left', 'bottom']).default('left'),
      vanish: shapes(wide).optional(),
      /** 왼쪽, 위, 너비 */
      actor: z.object({ image: image(), move: z.enum(['ride', 'climb', 'glide']), wide: box, tall: box }).optional(),
      then: z.object({ by: z.enum(['fade', 'stripes']), ko: pair, en: pair }).optional(),
      lights: shapes(z.array(wide)).optional(),
      timer: z.number().int().optional(),
      stars: z.number().int().optional(),
      /** 화면이 잘릴 때 기준이 되는 자리 */
      focus: shapes(wide),
      /** 글자가 끝나는 높이. 낮은 화면에서도 여기까지는 자르지 않는다. */
      keep: shapes(z.number()).optional(),
      /** 화면 높이의 몇 배를 스크롤하는 동안 머무는지 */
      length: z.number().positive(),
    });
  },
});

const news = defineCollection({
  loader: glob({ base: './src/content/news', pattern: '{ko,en}/*.mdx' }),
  schema: z.object({
    title: z.string().min(1).max(60),
    description: z.string().min(1).max(180),
    category: z.enum(['notice', 'devlog', 'feature', 'behind', 'update', 'patch', 'event']),
    /** 개발일지 번호 */
    number: z.number().int().positive().optional(),
    published: z.coerce.date(),
    updated: z.coerce.date().optional(),
    cover: reference('media'),
    coverCaption: z.string().optional(),
    draft: z.boolean().default(false),
  }),
});

const page = (name: string) => file(`./src/content/pages/${name}.yaml`);

const verbs = defineCollection({
  loader: page('verbs'),
  schema: z.object({
    order: z.number(),
    verb: both,
    media: reference('media'),
    /** 링크를 공유할 때 대표 그림으로 쓸 항목 하나. 페이지는 늘 첫 항목에서 시작한다. */
    lead: z.boolean().default(false),
  }),
});

const places = defineCollection({
  loader: page('places'),
  schema: z.object({ order: z.number(), name: both, day: reference('media'), night: reference('media').optional() }),
});

const facts = defineCollection({
  loader: page('facts'),
  schema: z.object({ order: z.number(), label: both, value: both }),
});

/** 미디어 페이지의 비교. 같은 자리의 낮과 밤만 싣는다. */
const compares = defineCollection({
  loader: page('compares'),
  schema: z.object({
    order: z.number(),
    day: reference('media'),
    night: reference('media'),
    title: both,
  }),
});

const wallpapers = defineCollection({
  loader: page('wallpapers'),
  schema: z.object({ order: z.number(), media: reference('media') }),
});

export const collections = { media, timelapses, scenes, news, verbs, places, facts, compares, wallpapers };
