# Medify spec (extracted from WD401_Group09_RevisedProposalManuscript)

Raw text of manuscript pp. 34-103 (framework, objectives, scope, methodology, requirements, design, development). Mockups: docs/mockups/<page>-<view>.png (Appendix I, pp. 143-184).

Captions index:
- 143: Appendix I User Interface Mockups Desktop View Landing Page
- 144: Log In screen (default state). Log In screen (error state: credentials do not match an account).
- 145: Log In - Account deactivated · reactivate prompt after sign-in. Log In - Deletion requested · cancel-deletion prompt after sign-in.
- 146: Log In - Deactivated by administrator (FR-05). Sign Up - SMS Signup.
- 147: Sign Up - SMS verification. Sign Up - Number confirmed.
- 148: Today - Doses due - showing doses grouped by time of day. Today - Confirm dose (grouped) - with the dose confirmation prompt.
- 149: Today - Doses due (showing the remaining evening doses). Today - Confirm dose prompt.
- 150: Today - Medicines taken. Today - Not confirmed doses.
- 151: Today - Empty View (when no doses are scheduled). Medicines - List View (showing the user’s list of medicines).
- 152: Medicines - Schedule saved (showing the confirmation message after the schedule is saved). Add a medicine form - first step (medicine details).
- 153: Add a medicine form - second step (dosing schedule). Add a medicine form - final step (missed dose priority and companion alert).
- 154: Medicines - Medication Added confirmation. Add a medicine - Reducing dose (FR-09).
- 155: Add a medicine - Every few hours schedule (FR-11). Supply - Below threshold (showing a medicine running low on supply).
- 156: Supply - showing the refill entry for a medicine running low. Supply - showing the confirmation message after a refill is saved.
- 157: Record - This Week (showing the weekly adherence summary). Record - This Month (showing the monthly adherence summary).
- 158: Record - showing the dose history with search and filters. Record - screen comparing two weeks side by side.
- 159: Record - showing unconfirmed doses by time of day and the trend for each medicine. Record - screen listing the doses not confirmed in the past week.
- 160: Record - This Week · PDF saved. Record - This Month · PDF saved.
- 161: Weekly adherence summary in printable A4 format.
- 162: Monthly adherence summary in printable A4 format.
- 163: Companions - showing the user’s companion, a pending request, and the option to ask someone to be a companion. Companions - listing the people the user looks out for.
- 164: Companions - showing a companion’s medicines and today’s doses in view-only mode. My Account - with account details, deactivation, and deletion options.
- 165: My Account - screen showing the confirmation message after details are saved. My Account - screen with the deactivate account confirmation prompt.
- 166: My Account - with the delete account confirmation prompt requiring a password. Admin Account - screen listing user accounts with their status and actions.
- 167: Admin Account - log screen listing administrator actions with the time, administrator, and account affected.
- 168: Mobile View Splash Screen Onboarding Screen
- 169: Sign In & Sign In Error - default state and error state when credentials do not match an account. Sign In - account reactivation, cancellation of account deletion, and the message shown when an admini
- 170: Create Account - registration form, SMS verification code entry, and number confirmation. Today - Navigation (showing Still to take, Taken, and Not Confirmed).
- 171: Today - Daily medication schedule grouped by time of day, showing dose status, a late confirmation, and the empty state.
- 172: Primary User Notification - in-app prompt, device notification, and SMS. Companion Perspective - unconfirmed dose alert (device and SMS) and late confirmation update.
- 173: Notification - notification sent to a companion when the primary user deactivates their account (mobile view). Deactivated Account - notification warning that a deactivated account will be permanently
- 174: Notification - sent to a companion when the primary user confirms a late dose. Notification - when a dose could not be verified because the primary user’s phone has not synced: device notification and
- 175: Other Notifications - Refill Due & Weekly/Monthly Export Ready. Dose Card - State Modals.
- 176: Medicines Navigation - medicine list and schedule saved confirmation. Add Medicine Form - medicine details, dosing schedule, and missed dose priority.
- 177: Add Medicine Form - time window, reducing dose steps, and as-needed options.
- 178: Add Medicine Form - with the Every few hours schedule.
- 179: Supply Navigation - medicines below the refill threshold and the refill entry. Record Navigation - weekly and monthly summaries and dose history.
- 180: Compare periods, Patterns, and Missed doses- comparison of two weeks, patterns and trends, and the missed doses report. Mobile - date range and options for the monthly record, the weekly record, and t
- 181: Exported PDF -Weekly summary (left) e.g. 14 to 20 September 2026 and Monthly summary (right) 1 to 30 September 2026 Companion View - incoming companion request, current companion, and the option to as
- 182: Companion - people the user looks out for and a companion’s medicines in view-only mode. ​
- 183: Your Account - details saved confirmation, deactivate account prompt, and delete account prompt requiring a password.
- 184: Voice - opening the app with a voice command, listening on the Today screen, and the confirmation prompt before a dose is recorded.


<!-- page 34 -->
Many devices and applications remain too complex for older users who would benefit from
them the most. Medify addresses this issue by providing a duplicate-entry guard within an
interface designed for this group. Medify also records when each dose is taken, delivers
adherence summaries to the user rather than to a party overseeing them, and routes an
unconfirmed dose to a companion the user has chosen, so that support arrives without
displacing the user's control over their own regimen.
Conceptual Framework
This study uses the Input-Process-Output (IPO) model as its conceptual framework.
The model establishes a relationship between the inputs of the project, the development
process, and the outputs that the system will generate. It was selected due to its clear progress
from need and requirement analysis through development and evaluation of the complete
cross platform medication tracking system along with alerts.
Input is the information which provides the foundation to build the system.  The
specification includes the motivation derived from the needs of independent adults who take
care of themselves and their medication regime and from their existing practices, the gap
found in the reviewed literature, and the requirements functional and non-functional for the
system. It also includes the hardware and software that the system needs, which include a
cross-platform development environment, real-time backend, SMS gateway, and push
notification service, along with a calendar exportation format.
The Process consists of the key activities required to build the system mentioned
above. These begin with the needs analysis, during which the users are identified and their
needs are clarified. After that, the researchers select the design of the system and database
structure. Moreover, they also develop interfaces for carrying out the process of developing
the system’s modules.  Core modules for development include user and medication
scheduling management, dose registration through confirmation with a duplicate entry
prevention module, time window scheduling with dose prompts and grace period alerts, and

<!-- page 35 -->
two-stage companion alerts with escalation. Among the other supporting modules are
medicine inventory & refill, adherence reporting with dose history, filtering, sorting,
searching, week-over-week and month-over-month comparisons, weekly missed dose
reporting, account administration & life-cycle management, one-way calendar schedule
export in iCalendar (.ics) format and voice activated dose confirmation.
The Output is the proposed Medify system, a single cross-platform application in
which an account may hold both the primary-user and companion roles, together with the
exportable dose schedule, adherence reports, and system documentation. The system is
evaluated against the ISO/IEC 25010 quality characteristics of functional suitability,
performance efficiency, interaction capability, reliability, security, safety, and flexibility
(International Organization for Standardization, 2023), as assessed by expert evaluators and,
for functional suitability and interaction capability, by the intended primary users and
companions.

<!-- page 36 -->
Figure 1
Input–Process–Output (IPO) Model of the Proposed Medify: A Cross-Platform Medication
Tracking System with Companion Alerting  for Independent Adults Managing Medication
Regimens

<!-- page 37 -->
Objectives of the Study
General Objective
The general objective of this capstone project is to design and develop Medify, a
cross-platform medication tracking system with companion alerting that supports medication
self-management among independent adults, and to evaluate its product quality against the
ISO/IEC 25010 standard.
Specific Objectives
Specifically, the project aims to:
1.​ Design the architecture of the system, database design, and user-friendly interface of
the suggested system.
2.​ Develop modules to support medication management and scheduling; dosage
confirmation using dosage log with prevention of duplication entry; scheduling
windows with reminders for dosages and grace period alerts; companion alert
escalation; medication inventory management; reporting with dose history, filters,
sorting, searching, comparing across periods, and weekly reports for missed dosages;
account administration and lifecycle management; single-direction calendar export in
the iCalendar (.ics) format; and vocal confirmation for dose intake.
3.​ Evaluate the developed system against the ISO/IEC 25010 quality characteristics
(International Organization for Standardization, 2023) of functional suitability,
performance efficiency, interaction capability, reliability, security, safety, and
flexibility, as assessed by expert evaluators across all seven characteristics and by the
intended primary users and companions for functional suitability and interaction
capability through user acceptance testing and a usability questionnaire.

<!-- page 38 -->
Scope and Delimitations
Scope
This capstone project aims to develop Medify, a cross-platform medication tracking
system consisting of a mobile application and a web application. Medify is a single
application and not two products; this is because both the primary user and companion share
the same account using the paired accounts model discussed above. The key innovation in
the project is the confirmation dose logging where the user confirms taking the doses. Each
time a patient takes more than one medicine, he confirms each individually. After confirming
a dose, it cannot be entered twice in the same guard period, which indicates the last time it
was entered.  The user can also mark the dose that was scheduled as intentionally skipped. A
skipped dose status is not the same as an unverified dose. This helps to maintain accuracy in
the adherence report and prevents the generation of the accompanying reminder as a user
who has intentionally omitted a dose does not require an inquiry at all. A companion who
does not take any medication himself is used for this function only.
This system consists of four regimen forms, namely daily, alternate day, tapering, and
interval regimens.  A fixed period of time is used to set up the number of hours between
doses, which is either four, six, or eight. The practitioners of healthcare at the host institution
explained that such regimes are normally observed in particular for the antibiotics. Either the
time of day when each dose is taken can be determined or an interval of time within the
morning, afternoon, or evening can be specified. This is done to make sure that the program
in the system does match the prescription written. The suggested time should be the same
because a consistent time in a day is more recommended in a medical setup. The time
interval allows entry of a prescription in the form of a fraction of a day, while at the same
time avoiding input of a slightly delayed dose as missing. The scheduling of interval
regimens can be done only using clock time as an hour interval between dosages cannot be
linked to any period of the day.

<!-- page 39 -->
On the due date of the dose, the system sends a notification to the user. Upon
responding to the notification, the confirmation control opens for the particular dose such that
the confirmation made will create the record and not the notification.  There will be no
further reminder issued to the user if he has indicated that a particular dose has been taken or
missed by him on purpose. Each medicine comes with a priority level of low, medium, or
high. The priority determines the grace period for this medicine. The day’s dosage list is
categorized into three parts: morning, afternoon, and evening, depending on the doses of the
medicines to be taken in each period. The user may also record whether a medication is to be
taken before a meal, after a meal, or with no meal requirement, as stated on their prescription.
That information is used to group the doses within each period into those taken before a
meal, after a meal, and with no meal requirement, and affects no timing behavior in the
system. The alert sent to the companion names the medication, its dosage and the scheduled
time, so that the companion can remind the primary user of the specific dose concerned. The
companion may also view the paired account's medication list, schedule and dose record in
read-only form. The grace period is the interval following the scheduled time within which
the user may still confirm the dose: 15 minutes for high-priority medications, 30 minutes for
medium-priority medications, and 60 minutes for low-priority medications. A higher priority
therefore produces a shorter window and a faster alert. For a dose scheduled within a time
window rather than at a fixed clock time, the grace period runs from the end of that window.
The windows are defined as morning (06:00–11:00), afternoon (11:00–17:00), and evening
(17:00–22:00). An unconfirmed high-priority dose scheduled in the morning window is
therefore reported to the companion at 11:15. Health workers at the host facility confirmed
that a fixed clock time should be the default and that patients ordinarily drift an hour or two
within the day. The clock boundaries of the three windows remain provisional, and are to be
confirmed with the independent adults interviewed in the second phase of requirements
gathering. Alerting proceeds in two stages. If the dose remains unconfirmed when the grace
period elapses, the paired companion is notified so that they may check in with the user. If it
is still unconfirmed sixty minutes later, the same companion is notified a second time.
Escalation increases the persistence of the alert while keeping its audience the same.
Notifying a second contact would require the primary user to nominate people they may not

<!-- page 40 -->
wish to involve, and would disclose their medication behavior more widely than the design
permits. Two reminders to one nominated companion keep the disclosure at the minimum the
user has consented to. Health workers consulted during requirements gathering
independently advised against further repetition, on the ground that a user notified repeatedly
would uninstall the application, so the two-stage limit serves the system's continued use as
well as the user's privacy.
In addition to the features described, the system allows the user to export their
confirmed medication schedule as an iCalendar file to any calendar of his or her choice. This
is done to avoid a need to develop the in-application calendar, and it negates the need to read
or write any other application’s data directly. Notably, Medify manages dose confirmation,
the duplicate-entry guard, grace-period assessment, and companion escalation entirely within
the application, since a calendar reminder has no way to confirm that a medication was taken,
and dismissing a calendar event would not affect the escalation logic. The export is therefore
a convenience for users who wish to see their doses alongside the rest of their day, and no
core function of the system relies on it. Its limitations are set out in the delimitations.
The project’s supporting scope also includes medication stock and refill tracking in
which it allows users to record and monitor their remaining medication supply as well as
having weekly or monthly adherence summary reports, available in-app or as an export that
the user may bring to a consultation. The system also includes scoped voice interaction. The
device's own assistant launches the application by spoken command, for example "Hey
Google, open Medify." Alternatively, a spoken word may substitute for the tap as a means of
generating the confirmation screen before a scheduled dose. However, the confirmation
message will only be logged once the user confirms it on screen to prevent false intake
records being created by incorrect speech recognition.  In addition, the system offers an
easy-to-use interface that has big font sizes, high contrast, and streamlined navigation, all of
which will be tested on the target audience.

<!-- page 41 -->
The proposed system will be built through the use of cross-platform development
technologies (the React language is employed in the web application and Flutter for the
mobile one), application of Supabase technology for Authentication, real-time storage of
data, and row-based security use of Node.js system that provides schedule validation, grace
period checks, and escalation procedures, the SMS gateway allows one to send verification
codes and due dose reminders to registered phone numbers and also alerts those who failed to
confirm doses. Additionally, there will be the possibility to use Firebase Cloud Messaging to
send notifications and the iCalendar format will generate the dose schedule.
The user can view an entire dose history record that can be sorted, filtered and
searched based on medication, status and date. The user can even make comparisons for
adherence between any two weeks and any two months. The system determines those days
and times when doses were most frequently not confirmed. A weekly missed-dose report lists
each dose left unconfirmed with its medication, day, and time. An administrator role manages
accounts, including their activation and deactivation, without access to any account's
medication data. An account holder may deactivate their account, which is reversible, or
request its permanent deletion, which takes effect after a 30-day restoration period during
which signing in cancels the request. A deactivated account is permanently purged one year
after deactivation, and the account holder is notified by SMS thirty days beforehand.
Delimitations
The system provides no diagnostic information and no information about medications
beyond what the user has entered. Priority levels for medications in the system are
determined solely by the user. The project works independently of any health authorities,
hospitals and pharmacies. The system does not interpret prescriptions automatically; all
schedules, time windows, and priority levels are entered and configured by the user. The
companion role is limited to receiving alerts and to a read-only view of the paired account's
medications,
schedule
and
dose
record,
and
confers
no
remote-control
or
account-management capability over the paired account. The project does not implement a

<!-- page 42 -->
formal caregiver-managed or dependent-managed account structure. Scoped voice-activated
interaction is limited to mobile platforms.
Dose prompts and companion alerts are delivered by SMS to the mobile number
registered on the account, so delivery depends on neither the recipient's operating system nor
the application being installed and running. Where the Android application is installed, a
push notification is delivered in addition and provides a direct route to the confirmation
control. Users of other platforms receive the SMS and confirm their doses through the web
client. Two limitations remain. First, SMS delivery is handled by a third-party gateway and is
subject to that provider's delivery times and to network availability, neither of which the
researchers control; the dispatch bound in NFR-06 is therefore measured at hand-off to the
gateway rather than at receipt. Second, an SMS is held as plain text in the recipient's message
inbox, so a companion alert naming a medication may be visible to anyone with access to the
companion's handset. The companion is informed of this when accepting the pairing under
FR-23.
The process of integrating calendars is done as a one-way function. The users are
provided with medication tracking calendar files (.ics) which they can then open in any
desired calendar application. The calendar data remains untouched and is not recorded by the
system because, as noted by Alhammad et al. (2024), patients think about the data access the
applications request before selecting any health applications, which is the reason why Medify
does not request any calendar permissions. No function of Medify depends on the exported
file. The calendar information is not updated automatically, so any change to the regimen
requires a new calendar export. Actions taken in the calendar application, such as dismissing
a reminder or marking an event as done, have no effect on dose confirmation, grace-period
evaluation, or companion alerts.
Medify does not constitute a medical product, nor does it provide support for clinical
decision-making. The program does not interact with pharmaceuticals prescribed by
physicians. It does not analyze drug interactions, does not check if prescribed timings are

<!-- page 43 -->
clinically acceptable, nor does it suggest or make any modification of dosage, or examine
medical prescriptions. The user assigns priority levels, which do not possess any clinical
meaning in the Medify program. Priority only influences the duration of the dose grace
period. Medify generates a notification of the coming dose after the schedule, regardless of
the priority level. If the dose does not receive confirmation when the grace period finishes,
the system sends out a companion reminder. Moreover, the system does not exempt any dose
from receiving the notification. Users manually input the meal requirement information by
simply taking it from prescriptions without any involvement of Medify in either providing or
checking any meal requirement. Users must contact their prescriber regarding any decisions
related to their treatment. This is designed purposefully.
When the pairing is set up by the primary user it needs to be accepted by the
companion. No endorsement from the companion is required for the primary user to pause
the pairing or withdraw the pairing agreement. The notification sent to the companion
indicates that the scheduled dose failed to be received in the grace period. It also mentions
the name of the medicine along with the dosage and time. The companion has a chance to
refer to the information on medications, schedules, and dose record of the paired account.
The access to the information related to paired accounts is granted for reading only. There is
no possibility of changing the schedule or confirming the dose using the companion's
authority. The restrictions apply only to making actions with paired accounts information.
The information that someone receives their alerts is always stored in the system along with
its status and whether an alert was escalated.
This feature can be deliberately defeated by the main user. Entering the dose as
deliberately missed will prevent the alert from appearing alongside it, while suspending or
canceling the pairing relationship will disable the alerts.  The companion does not get
notified upon either event taking place. This is derived from the premise of the research as
opposed to an accident.  This arrangement provides a safety net which the user has chosen
for themselves, and the safety net which the user could not lower would be supervised by an
adult who this study has defined as managing their own medications. The system makes a

<!-- page 44 -->
forgotten dose visible to someone who cares. It does not make a refused dose visible to
someone who might object. Users who need oversight are outside the population this study
addresses.
In order for the grace-period assessment and companion alerting to take place, there is
a necessity for network connectivity. Both of these functions are located on the server so that
the user’s device does not have to be turned on or in use. The mobile application caches the
schedule of the user on the local device and ensures that the daily dose list remains visible
when it is offline. When the connection is back, all confirmations captured offline are
synchronized and queued. The grace-period evaluation occurs on the server, regardless of
whether the primary user’s device is connected or not. This means that the alert will work
even if the device is off or out of signal range. Thus, if the medication is unconfirmed and the
user did not synchronize the device within the grace period, the notification will be sent and
marked as unconfirmed as a confirmation may still not have reached the server.
Usability is assessed through a questionnaire administered at the close of a single
testing session, in which each primary user and companion carries out a fixed set of tasks.
The study does not measure adherence outcomes, behavioral change, clinical outcomes, or
the users' perception of the system's effect on their medication self-management. Each of
these requires the system to be used over an extended period, and an evaluation of that kind
is identified as recommended for future work. Medify makes no claim to improve health
outcomes. It records and presents when doses were confirmed, skipped, or left unconfirmed,
and any interpretation of that record rests with the user and their clinician.
The primary users who take part in user testing are independent people aged 50 and
above, although the target audience for the system under review consists of people aged 18
years and above. The target population group was deliberately identified since it stands the
best chances of encountering interface challenges of accessibility as well as is more likely to
be taking multiple medications, and as a consequence, it is under these conditions that the
duplicate-entry preventive feature and the companion alert are maximally effective.
Henceforth, the evaluation results refer to those conditions that the system operates under
rather than to its performance regarding the entire target population.

<!-- page 45 -->
The mobile application has been built exclusively for Android devices, as iOS is
outside the scope of this project. This means that the mobile coverage for the system is
restricted to Android users who are stated to cover 87.67% of the mobile traffic in the
Philippines (StatCounter, 2026). Nonetheless, adult iPhone users can still use the web
application, which can be accessed through any modern web browser and is not dependent on
the platform, and thus allows them to set up their medication, confirm the dosage, and review
their medications. An iPhone user receives due-dose prompts and companion alerts by SMS
in the same way as an Android user, and confirms doses through the web application. What
such a user does not receive is the supplementary push notification that opens the
confirmation control directly. Either role may therefore be held from any device with a
mobile number able to receive SMS.
Extension of the mobile and companion clients to iOS is identified as the principal
recommendation for future development. The architecture is prepared for it: all schedule
generation, grace-period evaluation, and alerting logic reside on the server rather than in any
client, the mobile client is built in Flutter, which compiles to iOS from the same codebase,
and no functional requirement of the system depends on an Android-specific capability.
Extension therefore requires the addition of a build target, enrollment in the Apple Developer
Program, and a platform-specific push notification integration to supplement the SMS
channel, rather than a redesign of the system. A subsequent study taking on this work would
also be positioned to examine whether adherence and alert-response behavior differ between
the two platform populations, which the present study cannot address. Health workers
consulted during requirements gathering proposed several extensions beyond the scope
defined here: scheduling for immunization under the National Immunization Program,
adherence support for tuberculosis treatment under TB DOTS, and family planning. They
further suggested that health workers might receive adherence summaries as a third party
alongside the user's nominated companion. These are recorded as recommendations for
future development and are not adopted in the present study. The first three concern regimens
administered or supervised by a health facility rather than managed independently at home,
and directly observed therapy in particular presupposes the supervising presence by whose

<!-- page 46 -->
absence the population of this study is defined. The fourth would place a clinical recipient in
a reporting path this study has deliberately directed to the user alone.

<!-- page 47 -->
Methodology
The project follows the Rapid Application Development (RAD) model, which divides
development into four phases: requirements planning, user design, construction, and cutover
(Shaker et al., 2023). User design and construction are carried out as a repeated loop in which
working versions of the system are built, shown to users, and revised. Each construction
iteration is held to a fixed time limit, or timebox, so that the schedule stays fixed and the
scope of each iteration is adjusted to fit it, rather than the reverse. The methodology therefore
provides the structure for the project's requirements analysis, requirement documentation,
design, development, testing, and deployment.
Figure 2
Rapid Application Development Model
Brief Description of the Methodology
RAD is chosen for the project because the capstone has a fixed end date, the final
defense, and RAD holds the schedule fixed while allowing the scope of each iteration to be
adjusted. The model has been applied to a mobile health application developed by a small
team in close collaboration with clinicians: Shaker et al. (2023) used its four phases to build
an application for psychiatric outpatients, piloted it with five patients, and concluded that
RAD could be a useful model for developing applications for clinical populations. J. P. Y.
Tan et al. (2023) likewise followed a RAD process to develop DrCovid+, a mobile health
application for the remote monitoring of COVID-19 patients, relying on the continual
engagement of stakeholders to obtain user feedback. Riadi et al. (2024), applying RAD to a

<!-- page 48 -->
web-based registration system, gathered requirements through observation and interviews
and evaluated the completed system through unit testing and a usability assessment based on
an ISO quality standard, an arrangement close to the one used in this study.
Justification for Using the Methodology
RAD suits Medify for four reasons. First, the project must be completed by a fixed
date. RAD fixes the time available to each iteration and adjusts what that iteration delivers,
which is the arrangement a two-semester capstone requires.
Second, a weakness is that systems do not work well when they depend on the user's
decision-making ability. The features that are likely to fail are those that include dose
verification, grace period and warning, duplicate entry prevention, and usability of the
interface in general. During the user design phase, working screens are tested with the target
audience before the next iteration is developed which enables fixing issues that might not be
discovered using requirements analysis while they are still inexpensive to correct. This
matters for a population some of whom lack technological expertise; iterative user testing has
been used to improve a mobile health application for older adults in multiple stages
(Tran-Nguyen et al., 2022).
Third, Medify consists of modules that can be built in order of priority: the core
safety function of confirmation and alerting first, and the supporting modules afterwards.
Modules that depend on one another, such as alert timing and dose confirmation, are placed
in the same iteration, so that neither is built against an assumption about the other.
Fourth, RAD relies on close and continuing contact between developers and users
rather than on a large development team, which suits a four-member group working with a
single host facility.

<!-- page 49 -->
Application of the Methodology
Requirements planning
Requirements are gathered in two phases. The first, completed before this proposal
was developed, involved semi-structured interviews with the health workers in RHU Sto.
Domingo about medication-adherence problems, discharge instructions, and the information
that a nominated companion would need to know in the event of an alert. The second will
involve interviews with independent adults who are responsible for their own prescribed
medication, to determine their current medication tracking methods, the causes of forgotten
or missed medication, and their expectations for a medication tracking tool. Interviews are
used in place of joint sessions of users and developers because the health workers and the
patients cannot be brought together at one time and place. The output of this phase is the
requirement set in Tables 2 and 3, in which each requirement's priority determines the
construction iteration that builds it. The one value left provisional, the clock boundaries of
the time windows in FR-10, is settled during user design.
User design
The researchers produced a preliminary design containing the essential elements of
the first iteration (medication scheduling, dose confirmation, and the simplest version of the
companion alert screen) and used it to define the system's boundaries in the context diagram
(Appendix E) and level-0 data flow diagram (Appendix F). Before each construction
iteration, the screens it will build are produced as mockups (Appendix I) and reviewed with
intended users and, where available, RHU Sto. Domingo personnel. Before construction
begins, the mockups are revised based on feedback about how usable and functional the
system is, whether the grace periods are reasonable, and how readable and accessible the
interface is.

<!-- page 50 -->
Construction
The system is developed over three timeboxed iterations. In the first, the team builds
processes 1.0 to 5.0. This covers adding and scheduling medications with grouping of the
day’s doses by part of the day and meal, confirming doses with a guard against duplicate
entries, evaluating grace periods, and sending alerts to companions, along with account
registration, deactivation, and deletion. The second iteration brings in medication inventory
and refill management, adherence reports that include dose history, filtering, sorting, search,
period comparison, and a weekly missed-dose report, plus account administration and the
scheduled purge of deactivated accounts. The third and final iteration adds exporting
schedules to a calendar and confirming intake by voice.  Each iteration ends with a feedback
session with at least five target users, which returns the system to user design for the next
iteration. Because the timebox is fixed, an iteration that cannot complete all its requirements
defers the least critical of them rather than extending its end date, and each deferral is
recorded with its reason in the change log maintained by the researchers. Requirements
bearing on the alerting safety function, and the accessibility requirements, are not deferred,
because the target users cannot operate the system without them.
Cutover
Once complete, the system is deployed and evaluated following the procedures in
Testing and Evaluation. Primary users and companions take part in user acceptance testing
and a usability assessment, while the expert evaluators assess the system against ISO/IEC
25010. Any defects that come up during cutover are fixed before the final release .

<!-- page 51 -->
Requirement Analysis
Target Host, Locale, or Organization
Rural Health Unit 1 Main Health Center – Sto. Domingo was chosen since the
patients there follow the practice covered by this study.  The health workers reported that the
numbers of patients who come for maintenance medication range from less than ten to more
than forty a day. Most are elderly people, and they use many medications at one time. This
facility deals with diseases such as hypertension and diabetes, and the patients usually get
their prescriptions for 30 days.
The suggested system does not control the internal procedures of RHU Sto. Domingo.
The center is where data will be collected and respondents selected from. The Medify app
can help people that independently administer their medication at home. Since Rural Health
Unit IV-Balibago could not accommodate the project, RHU Sto. Domingo was chosen for the
study. Afterwards, Sto. Domingo rural health unit accepted the project and allowed the
researchers to perform the initial requirements gathering among its employees.
Target Users
The following are the proposed intended users and evaluators for the system:
Primary Users. The primary users are independent adults who take care of themselves
by administering their prescription medicines. These are the primary users of Medify and will
be using the software for managing their medication schedule, confirming the medication
ingestion, getting reminders, tracking medication history, and using the medication
management capabilities of the system.
Companions. Companions are the chosen individuals by primary users to assist with
taking medications that have not been taken according to schedule. They receive an alert
when the conditions for escalation are met and may communicate with or encourage the
primary user. Healthcare workers indicated that this support should emphasize
communication and encouragement rather than forcing the primary user to take medication.

<!-- page 52 -->
Current Process or Existing Technical Situation
Medication management of patients post consultation is the focus of the currently
studied medication process (Appendix B). The first step involves the assessment of the
patient by a physician, nurse, or midwife in the health care facility. After the assessment, the
health worker advises the patient about their prescribed medication and how and when to
take it. The patient then leaves the facility with their prescribed medication along with
corresponding prescription instructions.
According to RHU Sto. Domingo staff, most patients receive maintenance medication
for 30 days. The patient provides the prescription to obtain their medication and after
approximately three months a new prescription will be issued to see if the medication is still
suitable or needs to be changed. Health workers also inform patients when they are supposed
to return to get their supply.
Patients mainly carry out the task of medication management at home after they leave
the facility. They depend either on their prescriptions, medication packaging, their memory,
or other reminder systems to determine when they need to take medicine. According to
healthcare professionals interviewed, medication schedules may specify the time for
medication to be taken or use a general time period such as morning or evening, which
mostly depends on the medication to be administered. Additionally, some medications may
require taking them after precise intervals such as after four, six, or eight hours.
Currently, there is no means of knowing that patients took the necessary dose after
discharge from the hospital. While healthcare professionals provide instructions on the
utilization of medications and let patients know when they can collect their next amount of
medicine, there is no system in place to monitor the intake of medications in-between these
times.

<!-- page 53 -->
Problems in the Current Process
The requirements-gathering interview with healthcare workers identified uncertainty
regarding whether a medication dose has already been taken as one of the primary concerns.
Healthcare workers reported that some patients, particularly older patients, may forget
whether they have taken their medication. One healthcare worker estimated that patients may
ask about this uncertainty approximately once, twice, or three times in a month. The
interview also identified a case in which a patient who was uncertain about a dose took the
medication again despite having already taken it.
Medication supply interruptions were also identified as a problem. According to the
healthcare worker, some patients do not return to the healthcare facility before their
medication supply is exhausted because of factors such as distance from the facility or
difficulty traveling to the healthcare center, particularly among older adults. Some patients
therefore run out of medication before they can obtain the next supply.
A second limitation is that no one monitors intake after the consultation. Once a
patient leaves the unit, health workers have no way of knowing whether prescribed doses
were taken.  Ordinary alarms or reminders can indicate when medication should be taken, but
they do not record what the user reports for a given dose or provide a record distinguishing a
confirmed dose from a missed or uncertain dose.
The interview also indicated that a trusted companion could provide additional
support for medication adherence. According to the healthcare workers interviewed, a
companion’s role is to prompt communication with the patient, not to pressure them into
taking their medication. They also indicated that an alert should identify the medication
involved because a patient may be taking several medications at the same time.
Healthcare workers further indicated that a short grace period may be appropriate for
medications requiring more precise timing. They recommended that medication schedules be
based on prescribed times or intervals rather than only broad periods of the day. They also
considered preventing an immediately repeated dose confirmation useful for reducing
accidental duplicate recording. For medication supplies, they considered a reminder

<!-- page 54 -->
approximately two to three days before expected depletion more appropriate than a reminder
one week in advance.
Overall, the current process presents concerns involving uncertainty about dose
intake, missed doses associated with forgetfulness, medication supply exhaustion, the
absence of post-consultation dose confirmation, and limited involvement of trusted persons
in medication-management support. These findings are based on healthcare-worker
observations and available documentary evidence and are not presented as direct findings
from primary-user interviews.
Data Needed by the System
Medify requires data that allow the system to manage medication schedules, record
dose confirmations, generate reminders and alerts, monitor medication supplies, and produce
medication-management records and reports. The required data include user and companion
information for identifying the primary user and establishing the user's selected companion;
medication information such as medication name, dosage, schedule, prescribed time or
interval, and other information needed to create a medication schedule; and dose-record
information such as the scheduled dose, confirmation status, and confirmation time.
The system also requires reminder and alert information, including the applicable
schedule, time window or grace period, reminder status, and companion escalation status.
Inventory information, such as medication quantity and refill-related information, is required
to support medication supply monitoring. Adherence data, including dose records and their
outcomes, are required for generating adherence reports. For calendar export, the system
requires medication schedule information necessary to generate an iCalendar (.ics) file. For
voice-enabled intake confirmation, the system requires the information necessary to process
the user's voice-based confirmation according to the implemented feature.
The specific data elements and relationships will be further defined during the system
design and database-development stages. Requirements identified through the analysis will
be traced to their corresponding source, including healthcare-worker interviews,
documentary evidence, or researcher design decisions.

<!-- page 55 -->
Methods for Gathering Requirements
The researchers use semi-structured interviews with healthcare workers at RHU Sto.
Domingo to gather information on four topics: the problems patients have managing their
medication, the instructions they receive, concerns about medication supply, and what role a
companion could play. This method fits the study because healthcare workers are the ones
who give patients their medication instructions, so they can describe the problems patients
run into after the consultation.
The researchers will also interview independent adults who manage their own
prescribed medication. The interviews will cover how they currently keep track of their
medication, what leads them to miss doses, and what they would expect from a
medication-tracking system. These participants are the primary users of Medify, so their
answers come from the people the system is built for.
Documentary review will also be used where medication records are available and the
facility permits access to them. These records can show how medication is currently
managed, but they do not replace direct feedback from primary users.
Finally, feedback on working versions of the system will be used to refine the
requirements throughout the User Design and Construction phases of the RAD model. Each
working version will be shown to primary users and, when their schedule allows, to the
health workers of RHU Sto. Domingo personnel. Feedback regarding the clarity of dose
confirmation, appropriateness of grace periods, notification behavior, and interface
accessibility is incorporated into subsequent construction iterations.
Together, these methods allow the researchers to gather requirements from
healthcare-worker experience, documentary evidence, direct primary-user feedback, and
iterative user review. This also allows each requirement to be traced to its source rather than
being presented as an unsupported assumption.

<!-- page 56 -->
Requirement Documentation
This section states what the proposed system must do and the quality it must meet in
doing it. The functional requirements in Table 2 describe the specific behaviors the system
performs, and the non-functional requirements in Table 3 describe the qualities those
behaviors must exhibit. Both incorporate the outcome of requirements gathering with RHU
Sto. Domingo health workers and will be revised once requirements gathering with
independent adults has concluded. Values confirmed with health workers during
requirements gathering are stated without qualification. One value remains provisional: the
clock boundaries of the morning, afternoon, and evening time windows in FR-10, which are
to be confirmed with the independent adults interviewed in the second phase. Health workers
confirmed all other values in Tables 2 and 3 except for the periods of retention in FR-05 and
FR-05a (30 days of preservation and one year of cancellation).
Requirements are stated using shall rather than allowed, so that each states a single
testable obligation. Each is assigned an identifier of the form FR-nn or NFR-nn, which
relates the requirement to the use case that realizes it in Appendix D.
Priority is recorded as High, Medium, or Low and generally corresponds to the
construction iteration in which the requirement will be built. High marks the first iteration,
which establishes the system's core safety function; Medium the second; and Low the third,
whose modules are the designated candidates for deferral should the timeline require it. Two
exceptions to this pattern are noted beneath Table 2.9, the second of which concerns Table 3.
Table 2 lists the functional requirements grouped into nine modules, presented as
Tables 2.1 through 2.9: account and access management, medication and schedule
management, dose confirmation and the duplicate-entry guard, companion pairing, dose
prompting and alerting, inventory and refill management, adherence reporting, calendar
schedule export, and voice-enabled intake confirmation.
Each module in Table 2 corresponds to a group of use cases in the use case diagram
in Appendix D. Account and access management (UC1) covers registering an account,
requiring authentication before any medication data is shown, editing a profile, and

<!-- page 57 -->
deactivating or deleting an account together with its associated records, with deletion taking
effect after a restoration period. Account administration (UC10) covers an administrator
viewing the list of accounts, deactivating or reactivating an account, and the audit log of
those actions. In medication management (UC5), creation, alteration, and removal of
medication records take place, along with preparing the day’s dose list based on the existing
regimens. Dose confirmation and the duplicate-entry guard (UC4) covers confirming a dose
as taken, recording a deliberate skip, making the confirmation control available only from a
defined point before the dose is due, preventing a second confirmation from being written
within the guard interval, and withdrawing a confirmation recorded in error. Companion
pairing (UC2) covers a primary user sending a pairing invitation, the companion accepting it,
and the primary user later pausing or revoking the pairing. Dose prompting, grace period, and
alerting (UC3) covers notifying the primary user when a dose becomes due, evaluating an
unconfirmed dose against its grace period, and recording the dose as unconfirmed once that
period elapses. It also covers escalating an alert to the paired companion, permitting a late
confirmation of that dose, and notifying the companion when a dose that triggered an alert is
subsequently confirmed. Inventory and refill management (UC6), adherence reporting
(UC7), and calendar schedule export (UC9) — presented as Tables 2.6, 2.7, and 2.8
respectively — cover supply tracking, adherence summaries, and schedule export as a
calendar file. Voice-enabled intake confirmation (UC8), presented as Table 2.9, realizes the
third-iteration module discussed in the note below.
Table 2. Functional Requirements
Table 2.1
Account and Access Management
Functional Requirement
User / Role
Description
Priority
FR-01 The system shall
allow a person to register an
account.
Primary User,
Companion
Creates a single account,
using a mobile number and
password, the number being
verified by a one-time code
sent by SMS,  that serves
High

<!-- page 58 -->
both the primary-user and
the companion role. An
email address may be added
as an optional profile detail.
It is never required, since
verification, prompts, and
alerts are delivered by SMS.
FR-02 The system shall
require authentication
before granting access to
any medication data.
Primary User,
Companion
No dose, schedule,
inventory or report data is
readable until the account
holder has signed in.
High
FR-03 The system shall
allow the account holder to
view and edit their profile.
Primary User,
Companion
Covers display name,
contact number, optional
email address and password.
Medium
FR-04 The system shall
allow one account to hold
the primary-user and
companion roles
concurrently.
Primary User,
Companion
A person managing their
own medication may also be
nominated as another
account's companion
without registering a second
account.
High
FR-05 The system shall
allow the account holder to
deactivate their account,
and to request permanent
deletion of the account and
all associated medication,
dose, inventory, and
adherence records.
Primary User,
Companion
Deactivation is the default
action. It suspends prompts
and alerts, hides the account
from its pairings, and
preserves the record, and the
account holder may reverse
it by signing in. A deletion
request takes effect after a
30-day restoration period,
during which prompts and
alerts are suspended and
signing in cancels the
request. When the period
ends, deletion gives effect to
High

<!-- page 59 -->
the right of erasure under
Republic Act No. 10173,
cannot be reversed, and
terminates any pairings the
account holds in either
direction. An account
deactivated by an
administrator under FR-05b
is reactivated only by an
administrator.
FR-05a The system shall
permanently purge a
deactivated account and all
its associated records one
year after the date of
deactivation.
System
Gives effect to the retention
limitation in Section 11 of
Republic Act No. 10173 by
bounding how long a
deactivated record is held.
The account holder is
notified by SMS thirty days
before the purge.
Medium
FR-05b The system shall
provide an administrator
role able to view the list of
accounts with their status
and registration date, and to
deactivate or reactivate an
account.
Administrator  The administrator manages
accounts only and holds no
read access to any account's
medication, schedule, dose,
inventory, or adherence
records (NFR-17).
Medium
FR-05c The system shall
record every administrator
action in an audit log stating
the action, the account
affected, the time, and the
administrator who
performed it.
System
Makes the administrator's
use of the role reviewable.
Medium

<!-- page 60 -->
FR-05d The system shall
require the account holder
to confirm deactivation or
deletion through a prompt
that states what the action
does and whether it can be
reversed, and shall require
re-entry of the password
before deletion.
Primary User,
Companion
Prevents an irreversible
action from being taken by
accident. The prompt
wording is shown in
Appendix I.
High
FR-06 The system shall
notify a paired account
when a pairing it
participates in is terminated
by deletion, or suspended
by deactivation or by a
pending deletion request.
System
Prevents a companion from
continuing to believe they
are receiving alerts for an
account that is no longer
active.
Medium
Table 2.2
Medication and Schedule Management
Functional Requirement
User / Role
Description
Priority
FR-07 The system shall
allow the user to add a
medication record.
Primary User Records the medication name,
dosage, form, regimen type,
scheduled times or time
windows, and priority level.
High
FR-08 The system shall
allow the user to edit or
deactivate a medication
record.
Primary User Deactivation preserves the dose
history for adherence reporting
rather than deleting it.
High

<!-- page 61 -->
FR-09 The system shall
support daily, alternate-day,
tapering and interval-based
regimen types.
Primary User A tapering regimen is recorded
as a sequence of steps, each
with its own dosage and date
range. An interval-based
regimen is recorded as a fixed
number of hours between
doses.
High

<!-- page 62 -->
FR-10 The system shall
allow each dose to be
scheduled either at a fixed
clock time or within a
designated time window.
Primary User The time windows are morning,
afternoon and evening. A fixed
clock time is the recommended
default;
health workers having advised
that a consistent daily time is
clinically preferable. The
window accommodates a
prescription expressed as a
period of the day and the
ordinary drift of a dose taken
an hour or two late, which
would otherwise raise a
companion alert. The clock
boundaries of these windows
(morning 06:00–11:00,
afternoon 11:00–17:00, evening
17:00–22:00) are provisional
pending the second phase of
requirements gathering.
High

<!-- page 63 -->
FR-11 The system shall
allow the user to record an
interval-based regimen as a
fixed number of hours
between doses.
Primary User  Doses are generated at that
interval from the first dose time
the user sets. Health workers
identified every-four, every-six
and every-eight-hour regimens
as common and strictly
observed, particularly for
antibiotics. The duplicate-entry
guard applies unchanged, since
the existing rule takes the
shorter of two hours or half the
interval to the next dose.
High
FR-12 The system shall
allow the user to assign and
later change a priority level
of low, medium or high to
each medication.
Primary User Priority determines the length
of that medication's grace
period. It carries no clinical
meaning within the system.
High
FR-13 The system shall
indicate on each medication
record that its name, dosage
and schedule are visible to
the paired companion.
Primary User  Makes the extent of the
companion's access visible to
the primary user at the point a
medication is entered, so that
the disclosure accepted at
pairing is not forgotten. Health
workers consulted during
requirements gathering advised
that an alert should identify the
medication, since a patient may
be taking several concurrently.
Medium
FR-14 The system shall
allow a medication to be
marked as taken on an
as-needed basis.
Primary User Records an intake that is not
tied to a scheduled dose. The
exemption from the
duplicate-entry guard is stated
as FR-21.
Medium

<!-- page 64 -->
FR-15 The system shall
generate the day's due doses
from the stored regimens
and present them in
scheduled order.
System
The daily dose list is the default
landing screen and is the user's
single view of what remains to
be taken. The list is grouped by
period of the day as specified in
FR-15b and by meal relation as
specified in FR-15a.
High
FR-15a The system shall
group the day's dose list by
meal relation (before a
meal, after a meal, or no
meal requirement) within
each scheduled time, and
show the number of doses
in each group.
System
A user taking several
medications at the same time
needs to see which are taken
before a meal and which after.
The grouping is a display
behavior only and does not
affect prompt timing,
grace-period evaluation, or
alerting.
High
FR-15b The system shall
group the day’s dose list by
period of the day (morning,
afternoon, or evening) and
show the number of doses
due in each part of the day.
System
Gives the user a first view of
how many medicines are due in
each part of the day. A dose is
assigned to a part of the day
using the clock boundaries
stated in FR-10, including a
dose set at a fixed clock time.
The meal-relation groups of
FR-15a sit within each part of
the day. The grouping is a
display behavior only and does
not affect prompt timing,
grace-period evaluation, or
alerting.
High
FR-16 The system shall
allow the user to record
whether a medication is to
be taken before a meal,
after a meal, or without a
meal requirement.
Primary User  Recorded as the user's
prescription states it and
displayed alongside the dose
and used to group the day's
dose list under FR-15a. The
system does not determine this
for any medication and holds
no data source from which it
could be inferred.
Medium

<!-- page 65 -->
Table 2.3
Dose Confirmation and Duplicate-Entry Guard
Functional Requirement
User / Role
Description
Priority
FR-17 The system shall
allow the user to confirm a
scheduled dose as taken.
Primary User
Records the dose as confirmed
together with the time at which
the confirmation was made.
High
FR-18 The system shall
allow the user to record a
scheduled dose as
deliberately skipped.
Primary User
A deliberate skip is a distinct
status from an unconfirmed
dose. It keeps the adherence
report accurate and suppresses
the companion alert for that
dose.
High
FR-19 The system shall
reject any confirmation for
a dose already recorded as
confirmed, deliberately
skipped, or unconfirmed at
the end of its grace period,
and shall display in place of
the confirmation control the
recorded status of that dose
together with the time at
which it was logged.
System
A user who opens the
application uncertain whether
they have taken a dose is
shown the answer rather than
an opportunity to record it
again. The rejection is
evaluated on the server rather
than by hiding the control, so it
holds across both clients and
for an action taken on a stale
notification. A dose that has
reached any of these states
does not become confirmable
again at any later time,
including after the guard
interval has elapsed, except
where the confirmation is
withdrawn under FR-21a or
the dose is confirmed late
under FR-30b.
High

<!-- page 66 -->
FR-20 The system shall set
the guard interval to the
shorter of two hours or half
the interval to the next
scheduled dose.
System
Confirmed with health workers
during requirements gathering
as suitable for the regimens
dispensed at the host facility.
High
FR-20a The system shall
measure the guard interval
from the time at which the
previous dose was
confirmed rather than from
its scheduled time.
System
A dose confirmed late would
otherwise carry a shortened
guard, which is the case in
which a duplicate entry is most
likely.
High
FR-20b The system shall
apply the duplicate-entry
guard independently to
each medication.
System
A user taking several
medications confirms each
separately, so a confirmation
for one medication does not
guard another.
High
FR-20c The system shall
not permit confirmation of
the next scheduled dose of
a medication until the guard
interval following the
previous confirmation of
that medication has
elapsed, and shall display
the time at which the
previous dose was logged
in place of the confirmation
control.
System
This is the condition the guard
interval governs. A dose
already taken is closed by
FR-19; the guard prevents the
following dose from being
recorded too soon after it,
which is the error health
workers described.
High
FR-20d The system shall
make the confirmation
control for a scheduled
dose available no earlier
than sixty minutes before
its scheduled time, and for
a dose scheduled within a
time window, no earlier
than the opening of that
window.
System
A dose taken shortly before its
scheduled time is ordinary
practice and is recorded with
the time at which it was
actually confirmed. A dose
confirmed several hours ahead
of its schedule is more likely a
mis-tap on the wrong row than
a dose genuinely taken. The
sixty-minute figure is
High

<!-- page 67 -->
provisional and is to be
confirmed with health workers
in the second phase of
requirements gathering.
FR-21 The system shall not
apply the duplicate-entry
guard of FR-20 and FR-20c
to medications marked as
as-needed.
System
An as-needed medication has
no scheduled doses, so there is
no next scheduled dose from
which a guard interval could
be computed, and a second
intake taken for symptom
relief is a legitimate event
rather than a duplicate entry.
FR-19 continues to apply,
since each as-needed intake is
recorded as a distinct event
rather than a second
confirmation of an existing
dose.
Medium
FR-21a The system shall
allow the user to withdraw
a confirmation recorded in
error within the guard
interval, returning the dose
to its unconfirmed state and
recording the withdrawal in
the dose history.
Primary User
The guard prevents a second
entry, so without a withdrawal
path a mistaken confirmation
would remain in the adherence
record permanently. The
withdrawal is retained in the
history rather than deleting the
original entry, so the record
shows what happened. A
withdrawal made after the
dose's grace period has elapsed
does not retroactively issue a
companion alert for that dose;
the dose returns to
unconfirmed and the user may
confirm or skip it. The
withdrawal window is
bounded by the guard interval
so that the adherence record
cannot be edited
retrospectively once the period
High

<!-- page 68 -->
in which a mistaken entry
would plausibly be noticed has
passed; a confirmation not
withdrawn within that period
stands.
Table 2.4
Companion Pairing
Functional Requirement
User / Role
Description
Priority
FR-22 The system shall
allow a primary user to
send a pairing invitation to
another account.
Primary User
Pairing is initiated by the
primary user only. A
companion cannot attach
themselves to an account.
High
FR-23 The system shall
require the invited account
to accept a pairing before
any alert is delivered to it.
Companion
A companion consents to
receiving information about
another person's medication
behavior and is not enrolled
by the primary user's decision
alone. On acceptance, the
companion is shown what an
alert contains and what the
read-only view of the paired
account shows.
High
FR-24 The system shall
allow the primary user to
pause or revoke a pairing
at any time without the
companion's agreement.
Primary User
Keeps the arrangement a
safety net chosen by the user
rather than a mechanism of
supervision.
High

<!-- page 69 -->
FR-25 The system shall
grant an account holding a
companion role read-only
access to the paired
account's medication list,
schedule, and dose record,
and no ability to modify
them.
System
Allows the companion to
remind the primary user of a
specific dose. The companion
cannot add, edit, or deactivate
a medication, confirm or skip
a dose, or manage the
account. Access ends when
the pairing is paused,
revoked, or terminated.
High
FR-26 The system shall
allow an account to hold
companion roles for more
than one primary user.
Companion
Pairing is directional and
independent, so a person may
be the nominated companion
of several accounts.
Medium
Table 2.5
Dose Prompting, Grace-Period Evaluation and Companion Alerting
Functional Requirement User / Role
Description
Priority
FR-27 The system shall
notify the primary user on
their own device when a
scheduled dose becomes
due.
System
Dispatched at the scheduled
time, or at the opening of
the window for a dose
scheduled within one.
Delivered by SMS to the
registered mobile number,
so it requires neither the
application to be installed
nor the device to be running
it, and additionally as a
push notification where the
Android application is
installed.
High

<!-- page 70 -->
FR-28 The system shall
open the confirmation
control for the relevant
dose when the due-dose
notification is acted upon.
Primary User
The notification is a route
to the confirmation control.
The dose is recorded only
when the user confirms it.
Applies to the push
notification. A user
prompted by SMS confirms
the dose through the mobile
application or the web
client.
High
FR-29 The system shall
not issue a due-dose
notification for a dose
already confirmed or
recorded as deliberately
skipped.
System
Prevents a prompt for a
dose the user has already
dealt with.
High
FR-30 The system shall
evaluate unconfirmed
doses against their grace
period on the server.
System
Evaluation runs on a
scheduled server process
and does not depend on the
primary user's device being
awake, connected or in use.
High
FR-30a The system shall
record a scheduled dose
as unconfirmed at the end
of its grace period and
close it to confirmation
within that grace period,
subject to the late
confirmation permitted by
FR-30b.
System
Establishes the third
terminal state for a
scheduled dose. The status
records that no
confirmation was received
rather than that the
medication was not taken,
which is the distinction
FR-34 also preserved in the
companion alert. A dose
confirmed within its grace
period and subsequently
withdrawn under FR-21a is
not closed by this
requirement, since it was
not unconfirmed at the end
of that grace period.
High

<!-- page 71 -->
FR-30b The system shall
allow a dose recorded as
unconfirmed to be
confirmed after its grace
period has elapsed,
recording it as confirmed
late together with the time
of confirmation, until the
next scheduled dose of
that medication becomes
due or the end of the
calendar day, whichever
is earlier.
Primary User
A dose taken after the
companion alert has been
issued is a dose taken, and
the record must say so. The
late status is retained rather
than overwritten, so the
adherence report
distinguishes a dose
confirmed within its grace
period from one confirmed
after it, and the alert already
issued is not withdrawn
from the record. Without
this path the system would
report a dose as
unconfirmed to a user who
has taken it, which is the
uncertainty
confirmation-based logging
exists to remove. The
duplicate-entry guard in
FR-20c applies to a late
confirmation exactly as it
does to an ordinary one.
High
FR-30c The system shall
notify the paired
companion when a dose
that triggered an alert is
subsequently confirmed.
System
Closes the loop opened by
FR-32. The companion is
already aware of that dose,
so no further information is
released; without this the
companion is left not
knowing whether the
check-in succeeded.
Medium

<!-- page 72 -->
FR-31 The system shall
apply a grace period of 15
minutes for high-priority,
30 minutes for
medium-priority and 60
minutes for low-priority
medications.
System
A higher priority produces
a shorter window and a
faster alert. Confirmed with
health workers, who
advised that an interval
beyond fifteen minutes
materially reduces
effectiveness for
time-critical medications.
High
FR-32 The system shall
send an alert to the paired
companion when a dose
remains unconfirmed at
the end of its grace
period.
System
Delivered by SMS to the
companion's registered
mobile number, and
additionally as a push
notification where the
companion has the Android
application installed, so that
a dose left unconfirmed
reaches the companion
without passing through the
primary user's device.
High
FR-33 The system shall
send a second alert to the
same companion 60
minutes after the first if
the dose remains
unconfirmed.
System
The second alert is
delivered to the same
companion through the
same channels as the first.
Escalation, so that a first
alert seen and set aside does
not become the end of the
matter. Limited to two
stages: health workers
advised that repeated
notification would prompt
the user to uninstall the
application.
High

<!-- page 73 -->
FR-34 The system shall
include in a companion
alert the primary user's
display name, the
medication name, the
dosage, and the scheduled
time of the dose that was
not confirmed within its
grace period.
System
The companion needs the
specific dose in order to
remind the primary user of
it. Where the alert is
marked unverified, it states
that the dose could not be
verified rather than that it
was not taken.
High
Table 2.6
Inventory and Refill Management
Functional Requirement User / Role
Description
Priority
FR-35 The system shall
allow the user to record
the remaining supply and
a refill threshold for each
medication.
Primary User
The threshold is expressed in
days of remaining supply,
defaulting to three days, from
which the dose count is
derived using the
medication's regimen.
Confirmed with health
workers, who rejected five
days and one week as
premature.
Medium

<!-- page 74 -->
FR-36 The system shall
decrement the remaining
supply by one each time a
dose of that medication is
confirmed.
System
Deriving the count from the
confirmation log keeps the
inventory consistent with the
intake record and adds no
further task for the user. A
confirmation withdrawn
under FR-21a restores the
count, so the inventory
remains consistent with the
dose record.
Medium
FR-37 The system shall
notify the user when a
medication's remaining
supply falls below its
refill threshold.
System
Delivered to the primary
user's own device so that a
refill can be arranged before
the supply is exhausted.
Medium
FR-38 The system shall
allow the user to record a
refill and reset the
remaining supply.
Primary User
Records the new count and
the date of the refill.
Medium
Table 2.7
Adherence Reporting
Functional Requirement User / Role
Description
Priority
FR-39 The system shall
compile weekly and
monthly adherence
summaries from the dose
event record.
System
Reports counts of
confirmed, confirmed late,
deliberately skipped and
unconfirmed doses,
grouped by medication and
by part of the day. The late
count is reported
separately so that a dose
taken after a companion
alert is not counted as
Medium

<!-- page 75 -->
either on-time adherence
or as a missed dose.
FR-39a The system shall
present a browsable
history of all dose events,
showing for each the
medication, scheduled
time, status, and
confirmation time.
Primary User
Derived from the existing
dose event record; no new
data is captured.
Medium
FR-39b The system shall
allow the user to filter the
dose history by
medication, by status, and
by date range.
Primary User
Derived from the existing
dose event record.
Medium
FR-39c The system shall
allow the user to search
the dose history by
medication name.
Primary User
Derived from the existing
dose event record.
Medium
FR-39d The system shall
present the adherence
counts of any two
selected weeks side by
side.
Primary User
Uses the four statuses of
FR-39, so a late
confirmation is not
counted as on-time or as
missed.
Medium
FR-39e The system shall
present the adherence
counts of any two
selected months side by
side.
Primary User
As FR-39d, by month.
Medium
FR-39f The system shall
identify the days of the
week and the times of day
at which doses were most
often left unconfirmed.
System
Shows when doses are
missed, not only how
many. Derived from the
existing dose event record.
Medium

<!-- page 76 -->
FR-39g The system shall
present a per-medication
adherence trend across a
user-selected date range.
Primary User
Shows whether adherence
to a medication is rising or
falling over time.
Medium
FR-39h The system shall
allow the user to sort the
dose history by date,
medication, and status.
Primary User
Derived from the existing
dose event record. Works
together with the filter of
FR-39b and the search of
FR-39c.
Medium
FR-39i The system shall
compile, each week, a
missed-dose report listing
each dose left
unconfirmed with its
medication, day, and
scheduled time.
System
Shows which doses were
missed and when, in
addition to the counts of
FR-39 and the pattern of
FR-39f. Delivered to the
primary user only.
Medium
FR-39j The system shall
present a weekly
summary of dose counts
by morning, afternoon,
and evening for each day
of the week.
Primary User
Uses the period boundaries
of FR-10 and the four
statuses of FR-39.
Medium
FR-40 The system shall
present the adherence
summary to the primary
user within the
application.
Primary User
Presented in the same
visual language as the dose
confirmation interface so
that no separate reading
skill is required.
Medium
FR-41 The system shall
allow the primary user to
export an adherence
summary for a selected
date range for sharing.
Primary User
Produces a file the user
may bring to a
consultation. The report is
delivered to the user, not to
a supervising party.
Low

<!-- page 77 -->
Table 2.8
Calendar Schedule Export
Functional Requirement User / Role
Description
Priority
FR-42 The system shall
export the user's dose
schedule as an iCalendar
(.ics) file.
Primary User
Conforms to iCalendar
v2.0 (RFC 5545): one
VEVENT per scheduled
dose, RRULE for
repeating regimens, one
component per step for
tapering regimens, and a
UID so that a re-imported
file updates existing
entries rather than
duplicating them.
Low
FR-43 The system shall
treat the exported file as a
static snapshot that does
not update when the
regimen changes.
System
A new export is required
after a change. No core
function of the system
depends on the exported
file, and action taken in
calendar software has no
effect on dose logging,
grace-period evaluation or
alerting.
Low

<!-- page 78 -->
Table 2.9
Voice-Enabled Intake Confirmation
Functional Requirement User / Role  ​
Description
Priority
FR-44 The system shall
be launchable by a
spoken command through
the device's own
assistant.
Primary User
For example, "Hey
Google, open Medify".
The system does not
implement its own speech
recognition.
Low
FR-45 The system shall
accept a spoken word in
place of a tap to open the
confirmation screen for a
due dose.
Primary User
The spoken command
opens the confirmation
screen and highlights the
dose. It is an alternative
path to the same control,
not a separate logging
mechanism.
Low
FR-46 The system shall
write a confirmation to
the dose record only after
the user has
acknowledged it on
screen.
System
Ensures a misrecognized
spoken command cannot
silently produce a false
intake record. See the
note below on this
requirement's priority.
High
Note. Two requirements break the pattern by which priority tracks construction
iterations. The first states that a confirmation may be written only after the user
acknowledges it on screen. This requirement forms part of the voice-enabled confirmation
module, a third-iteration item already designated as a deferral candidate. Although, it stands
in High priority position, as it works as a constraint of safety under certain conditions rather
than a feature. This constraint is hidden most of the time, but needs to be applied when any
voice input is being used; otherwise, the functionality of the system would collapse, as a
wrong command could lead to a situation when an erroneous input is stored, thus leading to

<!-- page 79 -->
violation of the overall idea of confirmation-based logging. The second requirement in Table
3 deals with the interaction. These requirements are assigned as High due to the target
audience of the system. Thus, the interaction is being designed from the very first round of
construction. No accessibility requirement therefore appears among the deferral candidates.
Table 3 states the qualities the system must exhibit in performing the behaviors listed
in Table 2. The quality attributes are those of the ISO/IEC 25010 product quality model,
against which the completed system is evaluated (International Organization for
Standardization, 2023). The 2023 edition of that standard renamed usability as interaction
capability and replaced portability with flexibility. Those names are used here so that each
non-functional requirement is described consistently with how it appears in the evaluation
instrument presented in Appendix J. Compatibility and maintainability are specified as
design requirements in Table 3 but are not put to respondents. Both concern the software's
relationship to other software and to the people who will later modify it, and neither is
observable to a primary user, a companion, or an expert evaluator using the system for a
fixed period. Compatibility and maintainability are stated as design constraints on the
delivered system rather than as characteristics assessed during the evaluation period.
Compatibility remains observable in practice, since respondents install the client on their
own handsets across Android versions, and the device and version of each participating
handset are recorded and reported descriptively. The seven characteristics assessed are those
an expert evaluator can judge, and they are set out in Chapter III. Safety is one of the
characteristics evaluated. ISO/IEC 25010:2023 added it to the product quality model, and
three of its sub-characteristics bear directly on Medify: hazard warning, fail safe, and
operational constraint. The system's purpose is to tell users what they have already taken and
to alert their companion when it cannot establish that they have. Functional suitability is not
restated in this table, since it is specified through the functional requirements in Table 2.

<!-- page 80 -->
Table 3. Non-Functional Requirements
Table 3.1
Interaction Capability
Non-Functional Requirement
Description
Priority
NFR-01
Body text shall be presented at
no less than 16sp, interactive
controls shall have a touch
target of at least 48dp, and text
shall meet a contrast ratio of at
least 4.5:1 against its
background.
Lowers the barrier for users
with reduced vision or limited
manual dexterity, the population
identified in the literature as
least well served by existing
tools.
High
NFR-02
Confirming a due dose shall
require no more than two taps
from application launch.
A dose is often confirmed in a
hurry. Any additional step is a
step at which the confirmation
is abandoned.
High
NFR-03
The day's dose list shall be the
default screen on launch.
The user's most frequent
question, what is still to be
taken today, is answered
without navigation.
High
NFR-04
Every error condition shall be
reported in a message that states
what happened and what the
user can do next, in plain
language and without technical
codes.
Supports self-descriptiveness, a
sub-characteristic added to
interaction capability in the
2023 edition of the standard.
Medium
NFR-05
A first-time user shall be able to
add a medication and confirm a
dose without assistance
following a single orientation
session.
Verified during the user testing
session described in the
evaluation methodology and
recorded in Part C of the user
acceptance testing form
(Appendix J-1).
Medium

<!-- page 81 -->
Table 3.2
Performance Efficiency
Non-Functional Requirement
Description
Priority
NFR-06
A due-dose notification shall be
dispatched to the SMS gateway
within 60 seconds of the
scheduled time or the opening
of the scheduled window.
The grace period is measured
from the scheduled time, so a
prompt delivered late consumes
the window in which the user
may still confirm. A
high-priority medication allows
only fifteen minutes in total.
The bound is measured at
hand-off to the gateway, which
is the last point the system
controls; delivery time on the
mobile network is outside it.
High
NFR-07
A dose confirmation shall be
recorded and reflected in the
interface within 2 seconds
under normal network
conditions.
The interface state, the
inventory count and the pending
grace period must all reflect the
confirmation before the user
leaves the screen.
High
NFR-08
Any screen shall become usable
within 3 seconds on a
mid-range Android device.
Measured on a device
representative of those held by
the evaluation respondents
rather than on a development
machine.
Medium
NFR-09
A companion alert shall be
dispatched within 60 seconds of
the grace period elapsing.
The value of the alert falls with
delay, since its purpose is to
prompt a timely check-in.
High

<!-- page 82 -->
NFR-10
The mobile client shall not run
a persistent foreground service.
Time-dependent evaluation is
performed on the server and
alerts arrive by push, so the
client need not
remain active and battery
consumption remains
negligible.
Medium
Table 3.3
Reliability
Non-Functional Requirement
Description
Priority
NFR-11
Due-dose notification shall be
dispatched by the same
scheduled server process that
performs grace-period
evaluation.
The prompt does not depend on
the client being open.
High
NFR-12
No confirmation recorded by a
user shall be lost.
Confirmations recorded while
the device is offline are queued
locally and synchronized when
connectivity is restored.
High
NFR-13
The day's dose list shall remain
viewable while the device is
offline.
The mobile client caches the
schedule locally so that the user
retains the record even without
a connection.
High
NFR-14
Grace-period evaluation shall
proceed independently of the
state of any client.
Evaluation runs as a scheduled
server process, so an unopened
or sleeping device does not
suppress an alert.
High
NFR-15
A companion alert for a dose
whose primary user device has
not synchronized within the
grace period shall be issued at
the end of that grace period and
marked as unverified.
The alert states that the dose
could not be verified rather than
that it was missed, since a
confirmation recorded offline
may not yet have reached the
server.
High

<!-- page 83 -->
Table 3.4
Security
Non-Functional Requirement Description
Priority
NFR-16
Authentication and session
management shall be provided
by the backend platform's
authentication service rather
than implemented by the
project, and credentials shall
never be stored in plain text.
The behavior itself is specified
as FR-02. This requirement
governs how it is realised, so
that no project-written credential
handling exists to be
implemented incorrectly.
High
NFR-17
The database shall enforce
row-level security so that an
account can read and write
only the records it owns.
Access control is enforced by the
database rather than by
application logic, so no account,
including the administrator
account of FR-05b, can read
another user's medication data,
apart from the read-only access
granted to a paired companion
under FR-25.
High
NFR-18
The payload of a companion
alert shall be addressed only to
the companion of an active
pairing, and shall contain no
information beyond that stated
in FR-34.
The primary user decides who
receives the alert by initiating
the pairing, and may pause or
revoke it at any time under
FR-24.
High
NFR-19
All data in transit between
client and backend shall be
encrypted using HTTPS/TLS.
Applies to both clients and to the
scheduled server process.
High

<!-- page 84 -->
NFR-20
The application shall not
request permission to read
from or write to the device
calendar.
Calendar interoperability is
achieved by exporting a file the
user opens themselves, so no
calendar permission is needed.
Reflects the principle of
collecting only what is strictly
necessary.
Medium
NFR-21
Health information shall be
treated as sensitive personal
information under Republic
Act No. 10173, processed only
on the specific and informed
consent of the data subject, and
deleted on request.
Governs both live operation and
the data collected during the
evaluation period.
High
Table 3.5
Safety
Non-Functional Requirement
Description
Priority
NFR-22
The system shall display the
time of the last confirmed dose
whenever the user opens a
medication whose dose has
already been logged.
Hazard warning. Replaces
recollection with a record at the
moment of doubt, which is the
point at which a dosing error is
made.
High
NFR-23
The system shall not record a
dose confirmation it cannot
write to the server and shall
queue it locally until it can.
Fail safe. No confirmation is
silently lost, and none is silently
invented.
High
NFR-24
The system shall state on the
medication entry screen that
priority levels carry no clinical
meaning and that dosage
Operational constraint. Marks
the boundary of what the system
is competent to do.
Medium

<!-- page 85 -->
decisions rest with the
prescribing clinician.
Table 3.6
Compatibility
Non-Functional Requirement
Description
Priority
NFR-25
The mobile client shall run on
Android 8.0 (API level 26) and
above.
Covers the devices in general
use among the target population
without excluding older
handsets.
High
NFR-26
The exported schedule file shall
conform to iCalendar v2.0
(RFC 5545) and open without
modification in Google
Calendar, Apple Calendar and
Outlook.
A single exported file works
across platforms, which is why
no proprietary in-application
calendar is built.
Medium
NFR-27
The web client shall function in
current versions of Chrome,
Edge, Firefox and Safari.
The web client is the route by
which a user without an
Android device can still operate
the system.
Medium
Table 3.7
Flexibility
Non-Functional Requirement
Description
Priority
NFR-28
The interface shall adapt to
screen widths from 320dp
upward without horizontal
scrolling or loss of function.
Interface adaptability is
identified in the literature as a
requirement for older users
whose device familiarity and
screen size vary.
Medium

<!-- page 86 -->
NFR-29
All schedule generation, grace
period evaluation and alerting
logic shall reside on the server
rather than in any client.
An additional client platform
can therefore be added
without reimplementing or
duplicating time-dependent
logic.
High
Table 3.8
Maintainability
Non-Functional Requirement
Description
Priority
NFR-30
The mobile client shall be built
from a single codebase capable of
compiling to a second platform
without redesign.
Flutter compiles to iOS from
the same source, so extension
is the addition of a build
target rather than a rewrite.
Medium
NFR-31
Time-dependent business logic
shall be isolated in a single server
component, separate from data
access and from presentation.
Grace-period lengths, the
escalation interval and the
guard interval can then be
changed in one place
following the review with
health workers.
Medium

<!-- page 87 -->
Design of Software, System, and Application
This section presents the design of Medify as a set of related models, each of which
refines the one before it. The process design establishes what changes in the medication
management process the system is introduced into. The system design establishes the
boundary of the software and the processes within that boundary. The software design
establishes the data those processes act on. The application design establishes what each
actor does with the system and how the interface presents it. Every model is traceable to the
requirements in Tables 2 and 3 and forward to the use case that realizes it, so that the design
is read as the intermediate step between the requirements and the build rather than as
illustration.
Design of the System
The system design is expressed as a data flow model in two levels, and the two are
read together.
Context diagram (Appendix E). The context diagram represents Medify as a single
process, numbered 0, and establishes what lies outside it. The five external entities are
identified: the Primary User who inputs the regimen and verifies the dosage; the Companion
who accepts the pairing and receives notification; the Device Voice Assistant which converts
the spoken command to start and confirm the actions into the system; the Push Notification
Services (FCM) whose job is to transmit request to somebody outside and return the
confirmation; the External Calendar Application that receives the iCalendar that was sent to
it. There are two flows that we will distinguish: those which start with an action taken by a
person (user initiated flow) and those which originate with the server process
(system-initiated flow). The distinction will be introduced into the Level 0 diagram and in
this way we will illustrate NFR-29 requirements stating that all the time-dependent
functionality should reside at the server side, not in any client device.
Based on the diagram, there are three boundary decisions explicitly stated. It is
obvious that the flow to the External Calendar Application is one-way, with no return flow,
since the file exported there is a snapshot and no functionality of the system depends on it

<!-- page 88 -->
(FR-43, NFR-20). The flow to the Companion has no dose or priority level, and only the
drug name is transmitted, but only in the case if the primary user has activated such an option
(FR-34, NFR-18). The Device Voice Assistant only gives commands; it does not write any
dose records, which is the guarantee stated in FR-46.
Level 0 data flow diagram (Appendix F) represents the breakdown of process 0 into
its constituent parts. Any flow occurring at the interface of the system in the context diagram
will reappear in the Level 0 diagram, attached to whichever process produces or consumes it,
and no flow in Level 0 exists without a matching flow at the context level. It is this
continuity that makes the two diagrams one entity rather than two pictures, and this should be
the criterion for judging Level 0 diagrams.
They share seven data stores: D1 Accounts and Profiles, D2 Medication Records, D3
Dose Events, D4 Inventory, D5 Pairing Records, D6 Alert Records, and D7 Timing
Parameters. The nature of the couplings between these processes is the key to the design and
is mentioned directly without making assumptions based on the diagram. D3 Dose Events is
written by process 3.0 alone and read by processes 5.0, 6.0 and 7.0, so the dose confirmation
is the single source from which the grace-period evaluation, the inventory count and the
adherence summary are all derived; none of the three maintains a separate record capable of
diverging from it. Process 5.0 reads D5 Pairing Records to determine the destination of an
alert and D7 Timing Parameters to determine the grace period applicable to the medication's
priority level, which is why the grace-period lengths, the escalation interval and the guard
interval are held as parameters rather than embedded in the process logic (NFR-31). Process
3.0 reads D3 before writing to it, since the duplicate-entry guard is evaluated against the
existing confirmation record for that medication (FR-19, FR-20). Process 8.0 reads D2
Medication Records and writes outward only, holding no store of its own, which is the
model-level expression of the export being a static snapshot.
Only processes 1.0 through 5.0 are implemented in the first construction iteration.
Processes 6.0 and 7.0 belong to the second iteration, and process 8.0 to the third, in
accordance with the priority assignments in Table 2.

<!-- page 89 -->
Design of the Software
The software design is expressed as an entity relationship model in Appendix G and
specified field by field in the data dictionary in Appendix H. The two levels correspond
directly: each data store in the level-0 diagram is realized by one or more entities in the entity
relationship diagram, and each entity is specified in the data dictionary.
The schema is organized around an account–medication–dose event hierarchy. The
account entity is the parent of the medication records belonging to it, and medication is in
turn the parent of the dose_schedule and dose_event records belonging to it. As foreign keys
are established with the help of cascade constraints, the requirement for removing the
accounts leads to erasing all the data related to the account as well as it ends up connections
associated with this account. If the cascade constraints did not exist, the account removal
would lead to the emergence of orphan rows, with a relative thinking that they are receiving
notification from the account that does not exist anymore (FR-06).
There are three distinctions made in the model that involve decisions related to
design. The first distinction in the model separates entities that are created by the user from
those created by the system, for instance, account, medication, dose_schedule, taper_step,
and inventory that store what the user has inputted while dose_event, alert, and refill_record
store what is generated by the system. The second distinction deals with adherence_summary
which should be noted that it is presented as derived instead of stored. The necessary values
of adherence in accordance with FR-39 are derived from the dose event log through a
database view instead of keeping it as separate rows and the withdrawal of inventory
according to FR-36 is based on the same principle, now being implemented as a trigger on
the log. Neither of them can drift away from the record from which it is derived as neither of
them is the record. The third one deals with timing_parameter which is a reference table read
by grace-period evaluation and has no foreign key meaning that the timing values can be
adjusted and changed in the same place after consulting with healthcare specialists.
Access control is expressed in the schema rather than in application code. Row-level
security policies are defined on every table, and by default an account may read and write

<!-- page 90 -->
only the rows it owns. This satisfies NFR-17, and it is why no account, including the
administrator account of FR-05b, can read another user’s medication data. The
administrator’s policies cover only the account list and the audit log. The companion
restriction of FR-25 is expressed the same way. A policy grants the companion of an active
pairing read-only access to the paired account’s medication, schedule, and dose records, and
no policy grants it write access. That access lapses when the pairing is paused, revoked, or
terminated, so a different client cannot get around the restriction.
The software is distributed in four tiers, as shown in Table 4 with their corresponding
frameworks. This is in compliance with NFR-29, which specifies that all the schedule
generation, grace period evaluation and alerting logic is done at the server level, and nothing
is repeated at the client level. Therefore, Process 5.0 from the level-0 diagram is completely
performed at the server level, while processes 1.0 to 4.0 and 6.0 to 8.0 is carried out on both
the clients and the database.
Design of the Application
The application design specifies what each actor does with the system and how they
perform these actions.
Use case model (Appendix D). The use case diagram identifies three human actors:
the Primary User, the Companion, and the Administrator. It also identifies four non-human
actors: the Scheduler/Server Process, which initiates all time-based behavior, the SMS
Gateway, the Push Notification Service (FCM), and the Device Voice Assistant. The
scheduler is included as an actor deliberately. It initiates the dose prompt and the companion
alert, and the researchers wanted the diagram to show that this behavior does not arise from a
user action.
The use cases are grouped into ten packages: Account and Access (UC1), Companion
Pairing (UC2), Dose Prompting, Grace Period and Alerting (UC3), Dose Confirmation and
Guard (UC4), Medication and Schedule Management (UC5), Inventory and Refill (UC6),
Adherence Reporting (UC7), Voice-Enabled Confirmation (UC8), Calendar Export (UC9),
and Account Administration (UC10). These packages realize the nine modules named in

<!-- page 91 -->
Objective 2. Account administration and account lifecycle management are represented as
two separate packages, so that what every account holder does can be distinguished from
what only the administrator does. Each package maps to a process in the level-0 diagram, so
that a use case can be traced to the process that performs it and the data store that holds the
result.
Design of the interface (Appendix I) conforms to established needs. The font size
used for the texts is not less than 16sp, the programmed controls have a responsiveness of
48dp and the font color used gives it at least 4.5:1 contrast against the background (NFR-01).
Confirming an upcoming dosage needs not more than two taps on the application itself
(NFR-02). The first screen that is visible after the application is launched shows the
information about the upcoming dosage for the day that makes it easy for the user to see the
dosages due (NFR-03). All the errors occurring are communicated clearly naming the
problem and offering possible solutions (NFR-04). The interface is able to adjust to the sizes
of screens from 320dp and more without any horizontal scrolls or limitations (NFR-28).
These values are held as properties of a single reusable component rather than
repeated on each screen, so that the accessibility constraints are enforced in code rather than
left to a theme. The mockups in Appendix I are produced during user design before each
construction iteration and revised after each feedback session,  and the revisions are recorded
in the change log maintained by the researchers.
Traceability of the design
The models presented above form a single chain. A problem observed in the current
process (Appendix B) is answered by a behavior of the proposed system, bounded by the
context diagram (Appendix E) and performed by a numbered process in the level-0 diagram
(Appendix F); that process acts on a data store realized as an entity in the entity relationship
diagram (Appendix G) and specified in the data dictionary (Appendix H); the actor who
invokes it and the interface through which they do so are given in the use case diagram
(Appendix D) and the mockups (Appendix I); and the whole is stated as a numbered
requirement in Table 2 or Table 3 and tested by the corresponding item in Appendix J. No

<!-- page 92 -->
design element is present that does not answer to a requirement, and no requirement is left
without a design element that realizes it.
Development Section
This section states how Medify will be built; the languages the researchers will write,
the framework those languages will be written against, the database that will hold the
system’s records, the tools that will support the work, and the environment into which the
finished system will be deployed for testing and evaluation. Each choice is stated together
with the specific use to which it will be put in the system, so that the technical plan can be
read against the functional requirements in Table 2 and the non-functional requirements in
Table 3 rather than as a list of technologies
Development Language
Medify will be written in four languages, one for each of the four places code runs in
the architecture described in the technical background: Dart for the mobile client, TypeScript
for the web client, JavaScript executing on Node.js for the server component that performs
all time-dependent evaluation, and SQL together with PL/pgSQL inside the database. The
division is a consequence of NFR-29, which requires that all schedule generation,
grace-period evaluation and alerting logic reside on the server rather than in any client. Each
tier uses the language and technologies appropriate to its specific responsibilities, while the
system’s logic is assigned to the appropriate layer.
Dart. Dart will be used for the Android mobile client, which is the surface on which a
dose is actually confirmed. The researchers will write it as a set of screen, widget, service
and model files under lib/. lib/main.dart will hold the application entry point, the route table
and session restoration. lib/screens/dose_list_screen.dart will render the day’s dose list that
FR-15
generates
and
that
NFR-03
requires
as
the
default
launch
screen.
lib/screens/confirm_dose_screen.dart will implement the confirmation path that FR-17
specifies and that NFR-02 restricts to no more than two taps from launch, and it will render
the last-confirmed-time statement required by FR-19 and NFR-22 in place of the
confirmation control once a dose has been logged. lib/widgets/dose_card.dart will carry the

<!-- page 93 -->
accessibility constants of NFR-01 in one place, so that the 16sp minimum type size, the 48dp
minimum touch target and the 4.5:1 contrast ratio are properties of a single reusable widget
rather than values repeated on each screen. lib/services/notification_service.dart will register
the Firebase Cloud Messaging token described in the technical background and will
implement the foreground and background message handlers that receive the due-dose
prompt of FR-27 and the companion alert of FR-32. lib/services/sync_service.dart will write
every confirmation first to a local sqflite queue and then to the backend, retrying on
reconnection,
which
is
how
NFR-12,
NFR-13
and
NFR-23
are
satisfied.
lib/services/voice_service.dart will handle the spoken command of FR-44 and FR-45 by
opening the confirmation screen only, never by writing to the dose log, which is the
guarantee FR-46 states. lib/models/ will hold plain Dart classes mirroring the database tables
so that no screen parses raw responses.
TypeScript. The React web client, which is where users will set up their full
medication schedule and view their adherence reports, will be written in TypeScript. The file
src/lib/supabaseClient.ts will define the single backend client configuration used by every
page, so authentication and session handling will live in one file. FR-07 through FR-14 will
be implemented in src/pages/MedicationFormPage.tsx. The form will check the regimen type
and present the FR-09 fields accordingly. For a tapering regimen, for example, it will collect
one dosage and date per step. src/pages/PairingPage.tsx will implement the pairing lifecycle
of FR-22 through FR-26, including the acceptance step and the pause and revoke controls.
src/pages/AdherenceReportPage.tsx will render the weekly and monthly summaries of FR-39
and FR-40, the history, comparison, pattern, and missed-dose views of FR-39a–j, and the
date-range export of FR-41. src/utils/icsExport.ts will hold the export logic of FR-42 and
FR-43 as pure functions that take a medication record and return iCalendar components: one
VEVENT carrying a UID, a DTSTART, and an RRULE for a repeating regimen, and one
recurring component per taper step where the dosage changes. The file will be delivered as a
browser download with the text/calendar media type, which is why the system never requests
calendar permission and NFR-20 holds. src/hooks/useRealtimeDoseEvents.ts will subscribe
to the backend’s real-time channel, so a dose confirmed on the phone updates an open web
page without a refresh. TypeScript is used in this tier instead of plain JavaScript because the

<!-- page 94 -->
dose, medication, and pairing records pass through many components, and a type error
caught at compile time is cheaper than a runtime error discovered during a respondent’s
testing session.
JavaScript on Node.js. JavaScript will be used for the server component, which is
small by design. The backend platform already provides authenticated data access, so the
researchers’ own server only handles work that must happen whether or not a client is
running. server/src/scheduler.js will hold a single cron-driven job that fires every minute and
is the only entry point for time-dependent work, as NFR-11 and NFR-14 require.
server/src/graceEvaluator.js will hold the arithmetic of FR-30, FR-31, and FR-33 as pure
functions: which doses are now due, whether a dose is still within its grace period, and
whether
an
unconfirmed
dose
has
passed
the
escalation
interval.
server/src/promptDispatcher.js will hand the due-dose prompt of FR-27 to the SMS gateway
within the 60-second bound of NFR-06, and send it as a push notification where the mobile
application is installed. It will not send the prompt for a dose already marked as deliberately
skipped, as FR-29 requires. server/src/alertDispatcher.js will build the companion payload
and is the single place where FR-34 and NFR-18 are enforced. The payload carries the
primary user’s display name, the medication name, the dosage, and the scheduled time, and is
addressed only to the companion of an active pairing. server/src/smsGateway.js will be the
single module through which every SMS is handed to the gateway, including the verification
code of FR-01, the prompt of FR-27, the alerts of FR-32 and FR-33, the purge warning of
FR-05a, and the pairing notices of FR-06. It will record the gateway’s acceptance response
for each dispatch. server/src/config/timing.js will load the fifteen-, thirty-, and sixty-minute
grace periods, the sixty-minute escalation interval, and the guard-interval rule from the
timing_parameter table, and no other file will hold these values. This satisfies NFR-31 and
means the values can be changed in one place after review with health workers.
SQL and PL/pgSQL. SQL will not be confined to queries issued from application
code. The schema itself will be written as versioned migration files held in the repository
under supabase/migrations/, structured around the entities in the entity relationship diagram
in Appendix G: table creation, row-level security policies giving effect to NFR-17 and FR-25

<!-- page 95 -->
so that an account can read and write only its own records and a companion role grants no
read access to the paired account's medication data, and the PL/pgSQL routines that belong
in the database rather than in application code — a trigger that decrements inventory on each
confirmed dose event (FR-36), a function that expands a medication record into scheduled
dose events for the four regimen types of FR-09 and FR-11, and a view that aggregates
confirmed, deliberately skipped, and unconfirmed dose counts for FR-39. All information
regarding the migrations and their schema is contained within the data dictionary of
Appendix H as opposed to being repeated here. Since these functions will be written as
database objects instead of within the application, the inventory counts and compliance
summary cannot become inconsistent with the dose event log from which they have been
extracted.
HTML and CSS. HTML and CSS will be used directly only for the public
distribution page described under Hosting and Deployment, which carries the application
description and the download link for the Android package. Within the two clients, layout is
expressed through the frameworks’ own component and widget systems with utility CSS
classes, and it is written to the responsive requirement of NFR-28. The system contains no
composited or designer-placed imagery: every element a respondent sees is either an
interface control or data that the respondent has entered, so no graphics-editing step forms
part of the development process.

<!-- page 96 -->
Framework
Three frameworks and two platforms will be used, one per tier. Table 4 states each
with the role it plays; the paragraphs that follow state how each supports the development of
this system in particular.
Table 4
Development Frameworks and Platforms by Tier
Tier
Framework or platform
Version
Role in Medify
Mobile client  Flutter (Dart)
3.x stable
Android application: dose list,
confirmation, push handling,
voice entry point, offline
queue.
Web client
React with Vite
(TypeScript)
React 18
Schedule entry, pairing
management, adherence
reports, iCalendar export.
Server
component
Express on Node.js
Node 20
LTS
Scheduled grace-period
evaluation, prompt and alert
dispatch.
Backend
services
Supabase
Managed
service
Authentication, PostgreSQL,
row-level security, real-time
subscriptions.
Push delivery Firebase Cloud Messaging Managed
service
Supplementary transport for
the due-dose prompt and the
companion alert where the
mobile application is installed.
SMS delivery  Semaphore
Managed
service
Transport for the verification
code, the due-dose prompt,
and the companion alert,
independent of the recipient's
device platform.
Flutter. Flutter supports this project on three specific grounds. It compiles a single
codebase to a second platform without redesign, which is the condition NFR-30 states and
which is what makes the extension to iOS identified in the delimitations an addition of a

<!-- page 97 -->
build target rather than a rewrite. It exposes accessibility constraints as widget properties the
researchers set directly, which is what allows NFR-01 to be enforced in code rather than left
to a theme, as detailed under Dart in Development Language. And its hot-reload cycle
shortens the build–feedback loop between the user design and construction phases of RAD,
since an interface change raised in a feedback session can be shown to the same respondent
in the same session.
React with Vite. React is used for the web client because the review and entry
screens are composed of repeated units – a medication row, a dose row, a summary card –
that are naturally expressed as components and reused across the schedule, report and pairing
pages. Vite builds the client to static files, which matters for deployment: the web client
becomes a directory of assets that a web server delivers, with no runtime of its own, which
keeps the deployed surface small and is what allows the client and the scheduled server
component to be separated into different containers.
Express on Node.js. Express is deliberately the smallest framework in the stack.
Because the backend platform already provides authenticated data access, The researchers’
own server is not a general application programming interface; it exists to run a scheduled
process and to expose the few endpoints that process needs, such as a health check and the
controlled alert trigger used during the evaluation described later in this chapter. It is
appropriate for the project confirmed by the fact that Node.js uses the same programming
language and the same ways of manipulating data to process the web client schedule, thus
eliminating the discrepancy between the schedule presentation and processing methods.
Supabase. Supabase provides authentication functionalities, the PostgreSQL database
along with row-level security and real-time subscriptions in the form of managed services. It
also plays an important role in development as it allows the team not to implement credential
handling as required by NFR-16 and shift the access control implementation to the database
engine as required by NFR-17. Its real-time channel also helps confirm events executed in
mobile clients in a web client without polling.

<!-- page 98 -->
Database
The PostgreSQL database will be used for the system, which will be managed using
Supabase. The following are the categories of data that will be stored within this database:
account and profile data, including each account’s status, deactivation date, and any pending
deletion request date, medication data with the regimen settings, dose data, inventory data,
pairing data, device data, alerts, administrator audit records, and evaluation timings. Out of
all of these groups, the inventory count and the adherence summary are two of them that are
not recorded as separate entities within the database, but rather are calculated through the
dose event log. The complete database schema, entity relationships, and data dictionary have
been included in Appendices G and H.
The schema is organized around the following account-medication-dose event
hierarchy that is depicted in the entity relationship diagram below: The account is a parent to
its medication event objects and the medication is a parent to its dose event objects. Foreign
key is defined using cascade constraints such that the deletion of account needed for FR-05
not only deletes the records related to the account but also breaks up all associations on both
sides of the association, unlike the other option that may leave behind orphaned rows that
will keep the partner thinking they are getting notifications.
Access control is done through the database level rather than using application code:
access control at the row level is implemented for all tables with conditions such that the
name of the logged-in user should match with the owner column of all rows accessed or
modified. This is the mechanism by which NFR-17 is met, and it is the reason no account,
including the administrator account, can read another user's medication data. The
companion's read-only access under FR-25 is expressed the same way, as a read policy
conditional on an active pairing with no corresponding write policy, so the restriction cannot
be bypassed by a different client.
Derived data is likewise kept consistent at the database layer rather than in
application logic. The inventory decrement required by FR-36 and the adherence summary
required by FR-39 are both implemented as database objects (a trigger and a view,

<!-- page 99 -->
respectively, detailed in Appendix H) rather than as separately maintained application data,
so that neither can drift from the dose event log they are derived from. The duplicate-entry
guard of FR-19 through FR-21 is supported by an index on the medication identifier and
confirmation timestamp, also detailed in Appendix H.
How the database will be developed. The schema will not be edited by hand in a
management console. Every change will be written as a numbered migration file, committed
to the repository, and applied with the Supabase command-line tool, so that the schema is
reproducible from the repository alone and every schema change is attributable to a commit.
Each group member will run the full backend stack locally in containers through that same
command-line tool, so that development and testing never touch the instance the evaluation
respondents are using. A snapshot will be taken before the first user testing session, and daily
automated backups will be kept until the last; the data collected during this period is handled
under NFR-21.

<!-- page 100 -->
Development Tools
Table 5 lists the tools the researchers will use and the purpose each serves. The
paragraph that follows expands on the one whose use requires a procedure rather than a
description: version control.
Table 5
Development Tools and Their Purpose
Tool
Purpose in the development of Medify
Visual Studio Code
Primary editor for Dart, TypeScript and SQL, with the Flutter, Dart
and ESLint extensions supplying analysis and formatting on save
Android Studio
Android SDK, emulator images at API level 26 and current, and
release signing of the Android package
Git and GitHub
Version control, branch and review workflow, issue tracking keyed
to requirement identifiers, and the change log referenced by the
three construction iterations described in the application of the
methodology
GitHub Actions
Continuous integration: static analysis and unit tests on every pull
request; release build on a tagged commit
Figma
Mockups for each construction iteration, produced during user
design and revised after each feedback session
Postman
Manual exercise of the server endpoints and of the backend data
interface, organised as one collection per requirement group
Supabase CLI
Runs the backend stack locally in containers; creates and applies
schema migrations
Docker and Docker
Compose
Packaging of the web client and the scheduled server component
into images, and their deployment to the host
Firebase console
Registration of the messaging project and dispatch of test messages
during notification development

<!-- page 101 -->
How GitHub will be used. The project will be held in a single repository containing
the mobile client, the web client, the server component and the database migrations, so that a
change spanning tiers is one commit rather than three. Three kinds of branches will exist:
main, which always holds the last deployable state; dev, into which work is integrated; and
short-lived feature/ branches, each named for the requirement it implements, for example
feature/FR-19-duplicate-guard. Every issue in the repository will be titled with the identifier
of the functional or non-functional requirement it realises, which makes the requirement
register in Tables 3 and 4 and the work log the same document seen from two sides. A pull
request into dev requires review by one member other than its author. dev is merged into
main only at the close of a construction iteration, and each such merge is tagged, so the three
iterations described in the application of the methodology leave three verifiable release points
rather than a narrative account of them. Deferral is recorded the same way: an issue closed
with a deferred label and a stated reason is the formal deferral that the methodology requires
to be entered in the change log.
Continuous integration. A workflow file at .github/workflows/ci.yml will run static
analysis and the unit test suites for both clients and the server component on every pull
request, and will fail the request if any check fails. For a tagged commit to the main, the
same workflow will build the release Android package and the container images mentioned
below.  This is important for the assessment since the build used by the respondent is always
generated through the same automation process as opposed to being created by a single
user’s PC.
Hosting and Deployment
The finalized system will involve three deployed units: the web client, the server
component that runs periodically, and the Android application that will be downloaded by the
respondents to their smartphones. All three will be served from a single virtual private server
rented from Hostinger, with the database and authentication remaining on the managed
backend service.

<!-- page 102 -->
Choice of hosting product. Hostinger offers Node.js deployment on its Business web
hosting and Cloud plans, where an application is deployed from a repository and managed
through the hosting panel, and separately on its virtual private server product, where the
subscriber holds full root access (Hostinger, n.d.-a). The managed path is not sufficient here
for two reasons. The system must run a persistent scheduled process rather than serve
requests, because NFR-11 and NFR-14 require grace-period evaluation to proceed
independently of any client; and the system is to be delivered as containers, which requires
root access to a Docker host. Hostinger documents Docker use on the virtual private server
product, taking a plan of two virtual processor cores, 8 GB of memory and 100 GB of storage
as a working baseline (Hostinger, n.d.-b). The researchers will therefore provision a virtual
private server of that class running Ubuntu Server 24.04 LTS, with the Docker engine and the
Compose plugin installed, a non-root deployment user, key-based authentication only, and a
host firewall permitting inbound traffic on ports 80 and 443 alone.
Domain name and DNS. A domain name will be registered for the evaluation,
medify-app.online , because the .online extension is cheap at most registrars and does not
have the same restrictions as country-code or .com variants, and because the name describes
the system itself rather than the organization it belongs to or the host facility it uses, which
would make the address unusable if the system was moved to another provider. Two DNS
records for the domain will be created on the registrar’s nameservers: an A record for the
main domain, which will point to the IPv4 public IP address of the VPS, hosting the web
client, and a CNAME record for the subdomain, api.medify-app.online , which will point to
the same VPS, which will host the Node.js server. The latter will have separate endpoints for
the health check and alert triggering, accessible through the subdomain and thus separated
from the web client endpoints, which are necessary to place in separate containers behind the
reverse proxy on the VPS.

<!-- page 103 -->
Testing and Evaluation
Two distinct activities are described in this section. Testing is the assessment carried
out by end users, who determine whether the system is usable, functional, understandable and
helpful in carrying out the process it is meant to support. Evaluation is the assessment carried
out by experts, who judge the technical quality of the system against criteria that require
professional knowledge of software behaviour rather than experience of use. Both are
anchored to the requirements documented in Tables 2 and 3. Every assessment item
corresponds to a stated requirement. The functional requirements are assessed through the
task set of the user acceptance testing form and through the functional suitability items of the
ISO/IEC 25010 evaluation instrument rather than item by item. Developer testing (static
analysis and unit test suites executed on every pull request) is described in the Development
Section and precedes both.
Table 6
Types of Testing, Requirement Coverage, and Method
Type
What it Checks
Requirements Covered  How it will be
Performed
Developer
testing
Whether each
module behaves
as specified
Functional requirements
in Table 2
Static analysis and unit
test suites executed on
every pull request
through the continuous
integration pipeline
Usability testing
Whether users can
learn and operate
the system
NFR-01 to NFR-05;
Objective 3 (interaction
capability)
Observed task
performance recorded
in Part C of the user
acceptance testing
form, followed by the
usability questionnaire
at the close of the same
session