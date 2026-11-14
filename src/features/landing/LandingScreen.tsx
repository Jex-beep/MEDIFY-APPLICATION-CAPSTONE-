import Head from 'expo-router/head';
import { useRef, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { repositories } from '@/data';
import { useLayout } from '@/hooks/use-layout';
import { layout, palette, spacing } from '@/theme';

import { FeaturesSection } from './FeaturesSection';
import { GetAppSection } from './GetAppSection';
import { HeroSection } from './HeroSection';
import { HowItWorksSection } from './HowItWorksSection';
import { LandingFooter } from './LandingFooter';
import { LandingNav } from './LandingNav';
import { PAGE_TITLE, type SectionId } from './landing-copy';
import { ProblemSection } from './ProblemSection';
import { Reveal } from './Reveal';

type LandingScreenProps = {
  /** The validated APK link; defaults to EXPO_PUBLIC_APK_URL (tests pass their own). */
  apk?: string | null;
};

type ColumnProps = {
  children: ReactNode;
  id?: SectionId;
  onMeasure?: (id: SectionId, y: number) => void;
};

/** A centred, revealed section; reports its offset so the nav anchors can scroll to it. */
function Column({ children, id, onMeasure }: ColumnProps) {
  return (
    <View
      style={styles.column}
      onLayout={(event) => {
        if (id && onMeasure) onMeasure(id, event.nativeEvent.layout.y);
      }}>
      <Reveal>{children}</Reveal>
    </View>
  );
}

/** The web landing page (143, it-8 D10) for signed-out visitors. No photos, no external files. */
export function LandingScreen({ apk }: LandingScreenProps) {
  const { isWide, width } = useLayout();
  const scroll = useRef<ScrollViewInstance>(null);
  const offsets = useRef<{ main: number; sections: Partial<Record<SectionId, number>> }>({ main: 0, sections: {} });
  const contentWidth = Math.min(width, layout.maxContent + spacing.lg * 2) - spacing.lg * 2;
  const year = repositories.clock.now().getFullYear();

  const jump = (id: SectionId) => {
    const y = offsets.current.sections[id];
    if (y !== undefined) scroll.current?.scrollTo({ y: offsets.current.main + y, animated: true });
  };
  const measure = (id: SectionId, y: number) => {
    offsets.current = { ...offsets.current, sections: { ...offsets.current.sections, [id]: y } };
  };
  const measureMain = (y: number) => {
    offsets.current = { ...offsets.current, main: y };
  };

  return (
    <>
      <Head>
        <title>{PAGE_TITLE}</title>
      </Head>
      <ScrollView ref={scroll} style={styles.page}>
        <LandingNav isWide={isWide} onJump={jump} />
        <View role="main" style={styles.main} onLayout={(event) => measureMain(event.nativeEvent.layout.y)}>
          <Column>
            <HeroSection isWide={isWide} width={contentWidth} onSeeFeatures={() => jump('features')} />
          </Column>
          <Column id="features" onMeasure={measure}>
            <FeaturesSection isWide={isWide} width={contentWidth} />
          </Column>
          <Column id="how" onMeasure={measure}>
            <HowItWorksSection />
          </Column>
          <ProblemSection />
          <Column id="app" onMeasure={measure}>
            <GetAppSection apk={apk} />
          </Column>
        </View>
        <LandingFooter year={year} onJump={jump} />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.light.background },
  main: { width: '100%', alignItems: 'center' },
  column: { width: '100%', maxWidth: layout.maxContent + spacing.lg * 2, paddingHorizontal: spacing.lg },
});
