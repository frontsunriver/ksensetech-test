import { fetchAllPatients, submitAssessment, generateAlertLists } from './patientApi';

async function main() {
  try {
    console.log('Fetching all patients from API...\n');
    
    const allPatients = await fetchAllPatients();
    
    console.log(`Total patients fetched: ${allPatients.length}\n`);
    const alertLists = generateAlertLists(allPatients);
    
    console.log(alertLists);
    
    console.log(`High-Risk Patients: ${alertLists.high_risk_patients.length}`);
    console.log(`Fever Patients: ${alertLists.fever_patients.length}`);
    console.log(`Data Quality Issues: ${alertLists.data_quality_issues.length}`);
    
    console.log('\nAnalysis complete!');
    

    if (allPatients.length > 40) {
        console.log("High-Risk Patients: ", alertLists.high_risk_patients);
        const submissionResult = await submitAssessment(alertLists);
        console.log('\nSubmission result:', JSON.stringify(submissionResult));

    }
  } catch (error) {
    console.error('Error:', error);
  }
}

main();

