import type { ClientEditionConfig } from './types';

/**
 * Copy and settings both editions share.
 *
 * A string lives in this file unless the editions differ, and each edition
 * overrides only its own. The copy rules are in the launch plan's "Page copy"
 * section: a lede says what the reader can do or find out, in their terms, in
 * about twenty words; a guarantee appears under a heading only where it changes
 * how the page is used; and nothing describes how Minute is built.
 */
export const SHARED_COPY: ClientEditionConfig['copy'] = {
  ledes: {
    editions:
      'Every Brief since Minute began, newest first. Open any date to read it as it was '
      + 'published.',
    indicators:
      'The latest bitcoin network and economic figures, each with its source and how often '
      + 'it updates.',
    // Overridden by each edition.
    signals: '',
    register:
      'How organisations that hold bitcoin handled accounting, custody and disclosure, as they '
      + 'reported it. Each fact is dated and sourced, and gaps are marked.',
    // Overridden by each edition.
    library: '',
    glossary:
      'Plain explanations of the terms the Brief uses, from the Mayer Multiple to the cash rate, '
      + 'with links to explainers by other publishers.',
    law:
      'The legislation, ATO rulings and court decisions on bitcoin held by a company or a fund, '
      + 'each linked to its source and dated with where it stands.',
    reports:
      'The latest research and papers from central banks, regulators and research firms, each '
      + 'with our summary and a link to the publisher.',
    reference:
      'Past Briefs, the figures and changes behind them, and reference material, in one place.',
    // Overridden by each edition.
    prepare: '',
    // Overridden by each edition.
    prepareTemplate: '',
    account: '{name}: your subscription, who has a seat, and the Service Statement you have read.',
    howWeMakeMoney:
      'Bitcoin Treasury Solutions earns from two things: Minute subscriptions, and the workshops, '
      + 'facilitation and coaching it runs for organisations.',
    help:
      'Tell us what is not working in Minute, or what you would like it to cover next. '
      + 'A tap is enough.',
    notInEdition: 'Your Minute subscription does not include this section.',
  },
  briefMargin: {
    news:
      'Headlines other publishers reported in the past day, each linked to the original. '
      + 'Bitcoin Treasury Solutions picks them and does not endorse them.',
    reports:
      'The latest reports from central banks, regulators and research firms, each linked to the '
      + 'publisher. New marks one added in the last two days. The summaries are ours.',
    report: 'A summary of the findings below, which carry the figures and their sources.',
    findings:
      'Listed when a change passes a set threshold, with the figures and sources behind it. '
      + 'Days with none are marked as quiet days.',
    changes:
      'Changes at providers and on public registers since the previous Brief. Open one to see '
      + 'its source.',
    indicators: 'The latest figures and the change since the previous reading.',
  },
  pastEditionMargin: {
    report: 'As published on the day. Changes and indicators appear on the current Brief only.',
    findings: 'Listed when a change passes a set threshold, with the figures and sources behind it.',
  },
  referenceDescriptions: {
    editions: 'Every past Brief, by date.',
    indicators: 'Latest figures, with sources and how often each updates.',
    signals: 'Dated changes at providers, regulators and standard-setters.',
    register: 'How organisations holding bitcoin handled accounting, custody and disclosure.',
    library: 'Reference notes, each dated and reviewed.',
    glossary: 'Plain explanations of the terms the Brief uses.',
    law: 'Legislation, rulings and court decisions, each with where it stands.',
    reports: 'Research and papers from central banks, regulators and research firms.',
  },
  referenceCaptions: {
    markets: 'Figures and changes, with dates',
    precedent: 'How others handled bitcoin, and the law and rulings about it',
    terms: 'What the words in Minute mean',
  },
  emptyStates: {
    briefNone: {
      headline: 'No Brief yet',
      detail: 'Your first Brief will appear here once it is published.',
    },
    briefQuiet: {
      headline: 'Nothing to report',
      detail:
        'None of the figures or registers Minute tracks changed enough to report. Most days '
        + 'are like this.',
    },
    pastQuiet: {
      headline: 'Nothing to report',
      detail: 'None of the figures or registers Minute tracks changed enough to report.',
    },
    editionsNone: {
      headline: 'No Briefs yet',
      detail: 'Each Brief is kept here once it is published.',
    },
    editionsPageEmpty: {
      headline: 'No editions on this page',
      detail: 'There are fewer editions than this. The first page has the latest.',
    },
    indicatorsNone: {
      headline: 'No figures available',
      detail: 'No figures are coming through at the moment. The fault is on our side.',
    },
    signalsNone: {
      headline: 'No changes recorded yet',
      detail: 'When a provider, register or standard that Minute tracks changes, it is listed here.',
    },
    registerNone: {
      headline: 'No entries yet',
      detail: 'Entries appear here as each one is reviewed and published.',
    },
    libraryNone: {
      headline: 'No reference notes yet',
      detail: 'Notes appear here as each one is reviewed and published.',
    },
    glossaryNone: {
      headline: 'No glossary entries yet',
      detail: 'Entries appear here as each one is reviewed and published.',
    },
    lawNone: {
      headline: 'No entries yet',
      detail: 'Legislation, rulings and cases appear here as each one is reviewed and published.',
    },
    reportsNone: {
      headline: 'No reports yet',
      detail: 'Reports appear here as each summary is reviewed and published.',
    },
    prepareNone: {
      headline: 'No templates yet',
      detail: 'Templates appear here as each one is reviewed and published.',
    },
  },
  notes: {
    briefNoChanges: 'No changes since the previous Brief.',
    reportWithoutFindings: 'No individual findings are listed with this Brief.',
    // {time} is the end of the day's window, in Melbourne time.
    headlinesQuiet: 'No headlines met our selection standard in the 24 hours to {time}.',
    headlinesNotYet: "Today's headlines have not been published yet.",
    // Overridden by each edition.
    prepareStorage: '',
    prepareNoPacks:
      'Nothing in progress on this device. Start from a template above, or open one and import '
      + 'a working copy someone has sent you.',
    registerFacts:
      'The accounting standard, custody arrangement, legal basis and disclosure each '
      + 'organisation used, as reported. Current values, gains and share prices are not '
      + 'included.',
    accountInvoicing:
      'Invoices are sent separately, outside the app. If a renewal date is close and you have '
      + 'not heard from us, get in touch.',
    accountSeats: 'To add or remove a seat, contact Bitcoin Treasury Solutions.',
    accountAcknowledgements:
      'When a new version of the Service Statement is published, you will be asked to read it '
      + 'before you continue. We record which version you read and when.',
    glossaryLinks:
      'Other publishers wrote these. Bitcoin Treasury Solutions checked each link and does not '
      + 'endorse them.',
    glossaryEntry:
      'General information about a term: what it means and how it is worked out. It says '
      + 'nothing about any holding or decision.',
    lawEntry:
      'General information about what the law provides or a decision found, and where to read '
      + 'it. It says nothing about any holding or decision.',
    lawSources:
      'Summaries are by Bitcoin Treasury Solutions. The source linked here is the authority.',
    reportEntry:
      'The summary and key points are ours, so read the report itself before you rely on them. '
      + 'Bitcoin Treasury Solutions does not endorse it.',
  },
  howWeMakeMoney: [
    {
      heading: 'Subscriptions',
      body:
        'Subscribers pay for Minute directly, and subscriptions are what keep it running.',
    },
    {
      heading: 'Workshops, facilitation and coaching',
      body:
        'We also run workshops, facilitate board and trustee sessions, and coach finance '
        + 'teams. Each is a separate engagement, agreed and invoiced on its own terms, and you '
        + 'can subscribe to Minute without ever taking one up.',
    },
    {
      heading: 'No referral fees or paid placement',
      body:
        'We take no referral fees, in either direction, from any provider, platform or professional. '
        + 'No one pays to appear in Minute or to change how they appear.',
    },
  ],
};
