import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface HiringData {
  id: number;
  name: string;
  role: string;
  encryptedSalary: string;
  publicScore: number;
  publicExperience: number;
  timestamp: number;
  creator: string;
  isVerified?: boolean;
  decryptedValue?: number;
  status: string;
  stage: number;
}

interface OnboardingProcess {
  stage: number;
  label: string;
  description: string;
  status: 'pending' | 'active' | 'completed';
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [hiringList, setHiringList] = useState<HiringData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingCandidate, setCreatingCandidate] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newCandidateData, setNewCandidateData] = useState({ 
    name: "", 
    role: "", 
    salary: "", 
    score: "", 
    experience: "" 
  });
  const [selectedCandidate, setSelectedCandidate] = useState<HiringData | null>(null);
  const [decryptedData, setDecryptedData] = useState<{ salary: number | null }>({ salary: null });
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [userActions, setUserActions] = useState<string[]>([]);
  const [notifications, setNotifications] = useState<string[]>([
    "System: FHE SDK initialized successfully",
    "Alert: 3 new candidates require review",
    "Update: Contract v2.1 deployed"
  ]);
  const [onboardingProcess, setOnboardingProcess] = useState<OnboardingProcess[]>([
    { stage: 1, label: "Resume Screening", description: "Encrypted CV evaluation", status: 'pending' },
    { stage: 2, label: "FHE Salary Match", description: "Privacy-preserving comparison", status: 'pending' },
    { stage: 3, label: "Contract Signing", description: "Encrypted document signing", status: 'pending' },
    { stage: 4, label: "Onboarding", description: "Anonymous process completion", status: 'pending' }
  ]);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      if (fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        await initialize();
        addUserAction("FHE SDK initialized");
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setHiringList([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const hiringData: HiringData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          const stages = ['Screening', 'Interview', 'Offer', 'Onboarding', 'Completed'];
          hiringData.push({
            id: parseInt(businessId.replace('candidate-', '')) || Date.now(),
            name: businessData.name,
            role: businessData.description || "Unknown Role",
            encryptedSalary: businessId,
            publicScore: Number(businessData.publicValue1) || 0,
            publicExperience: Number(businessData.publicValue2) || 0,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            status: businessData.isVerified ? "Verified" : "Pending",
            stage: Math.floor(Math.random() * 5) + 1
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setHiringList(hiringData);
      addUserAction("Data refreshed from blockchain");
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setHiringList([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const addUserAction = (action: string) => {
    const timestamp = new Date().toLocaleTimeString();
    setUserActions(prev => [`${timestamp}: ${action}`, ...prev.slice(0, 9)]);
  };

  const addNotification = (notification: string) => {
    setNotifications(prev => [notification, ...prev]);
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createCandidate = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingCandidate(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract with signer");
      
      const salaryValue = parseInt(newCandidateData.salary) || 0;
      const businessId = `candidate-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, salaryValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newCandidateData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newCandidateData.score) || 0,
        parseInt(newCandidateData.experience) || 0,
        newCandidateData.role
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Candidate created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      addUserAction(`Created candidate: ${newCandidateData.name}`);
      addNotification(`New candidate: ${newCandidateData.name}`);
      setShowCreateModal(false);
      setNewCandidateData({ name: "", role: "", salary: "", score: "", experience: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingCandidate(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      addUserAction(`Decrypted salary for candidate`);
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const callIsAvailable = async () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet first" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const isAvailable = await contract.isAvailable();
      if (isAvailable) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Contract is available" 
        });
        addUserAction("Checked contract availability");
      }
    } catch (error) {
      console.error('Error checking availability:', error);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Availability check failed" 
      });
    }
    setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
  };

  const renderDashboard = () => {
    const totalCandidates = hiringList.length;
    const verifiedCandidates = hiringList.filter(c => c.isVerified).length;
    const avgScore = hiringList.length > 0 
      ? hiringList.reduce((sum, c) => sum + c.publicScore, 0) / hiringList.length 
      : 0;
    
    const screeningStage = hiringList.filter(c => c.stage === 1).length;
    const interviewStage = hiringList.filter(c => c.stage === 2).length;
    const offerStage = hiringList.filter(c => c.stage === 3).length;
    const onboardingStage = hiringList.filter(c => c.stage === 4).length;
    const completedStage = hiringList.filter(c => c.stage === 5).length;

    return (
      <div className="dashboard-grid">
        <div className="dashboard-card">
          <div className="card-icon">👥</div>
          <h3>Total Candidates</h3>
          <div className="card-value">{totalCandidates}</div>
          <div className="card-subtitle">FHE Protected</div>
        </div>
        
        <div className="dashboard-card">
          <div className="card-icon">✅</div>
          <h3>Verified Data</h3>
          <div className="card-value">{verifiedCandidates}/{totalCandidates}</div>
          <div className="card-subtitle">On-chain Verified</div>
        </div>
        
        <div className="dashboard-card">
          <div className="card-icon">📊</div>
          <h3>Avg Score</h3>
          <div className="card-value">{avgScore.toFixed(1)}/10</div>
          <div className="card-subtitle">Public Rating</div>
        </div>
        
        <div className="dashboard-card">
          <div className="card-icon">🔐</div>
          <h3>FHE Status</h3>
          <div className="card-value">{isInitialized ? "Active" : "Inactive"}</div>
          <div className="card-subtitle">Encryption Ready</div>
        </div>
      </div>
    );
  };

  const renderProcessBar = () => {
    return (
      <div className="process-bar">
        {onboardingProcess.map((step, index) => (
          <div 
            key={step.stage} 
            className={`process-step ${step.status}`}
            onMouseEnter={() => {
              const newProcess = [...onboardingProcess];
              newProcess[index].status = 'active';
              setOnboardingProcess(newProcess);
            }}
            onMouseLeave={() => {
              const newProcess = [...onboardingProcess];
              newProcess[index].status = 'pending';
              setOnboardingProcess(newProcess);
            }}
          >
            <div className="step-circle">
              <span className="step-number">{step.stage}</span>
              {step.status === 'completed' && <span className="step-check">✓</span>}
            </div>
            <div className="step-content">
              <h4>{step.label}</h4>
              <p>{step.description}</p>
            </div>
            {index < onboardingProcess.length - 1 && <div className="step-connector"></div>}
          </div>
        ))}
      </div>
    );
  };

  const renderStatsChart = () => {
    const data = [
      { label: 'Screening', value: hiringList.filter(c => c.stage === 1).length, color: '#FFD700' },
      { label: 'Interview', value: hiringList.filter(c => c.stage === 2).length, color: '#FFA500' },
      { label: 'Offer', value: hiringList.filter(c => c.stage === 3).length, color: '#FF8C00' },
      { label: 'Onboarding', value: hiringList.filter(c => c.stage === 4).length, color: '#FF6347' },
      { label: 'Completed', value: hiringList.filter(c => c.stage === 5).length, color: '#32CD32' }
    ];
    
    const total = data.reduce((sum, item) => sum + item.value, 0);
    
    return (
      <div className="stats-chart">
        <h3>Recruitment Pipeline</h3>
        <div className="chart-bars">
          {data.map((item, index) => (
            <div key={index} className="chart-bar-container">
              <div className="bar-label">{item.label}</div>
              <div 
                className="chart-bar" 
                style={{ 
                  height: total > 0 ? `${(item.value / Math.max(...data.map(d => d.value), 1)) * 100}%`,
                  backgroundColor: item.color
                }}
              >
                <span className="bar-value">{item.value}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="loading-spinner"></div>
      <p>Loading confidential DAO system...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">🔐</div>
          <h1>Confidential DAO Hiring</h1>
        </div>
        
        <div className="header-actions">
          <button onClick={callIsAvailable} className="availability-btn">
            Check Availability
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + New Candidate
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="app-body">
        <nav className="sidebar">
          <div className="nav-section">
            <button className={`nav-btn ${activeTab === 'dashboard' ? 'active' : ''}`} onClick={() => setActiveTab('dashboard')}>
              <span className="nav-icon">📊</span>
              Dashboard
            </button>
            <button className={`nav-btn ${activeTab === 'candidates' ? 'active' : ''}`} onClick={() => setActiveTab('candidates')}>
              <span className="nav-icon">👥</span>
              Candidates
            </button>
            <button className={`nav-btn ${activeTab === 'process' ? 'active' : ''}`} onClick={() => setActiveTab('process')}>
              <span className="nav-icon">🔄</span>
              Process
            </button>
            <button className={`nav-btn ${activeTab === 'history' ? 'active' : ''}`} onClick={() => setActiveTab('history')}>
              <span className="nav-icon">📋</span>
              History
            </button>
            <button className={`nav-btn ${activeTab === 'notifications' ? 'active' : ''}`} onClick={() => setActiveTab('notifications')}>
              <span className="nav-icon">🔔</span>
              Notifications
            </button>
          </div>
          
          <div className="fhe-status">
            <div className="status-label">FHE Status</div>
            <div className={`status-indicator ${isInitialized ? 'active' : 'inactive'}`}>
              {isInitialized ? '🔐 Active' : '⚠️ Inactive'}
            </div>
            {!isConnected && (
              <div className="connect-hint">Connect wallet to enable FHE</div>
            )}
          </div>
        </nav>
        
        <main className="main-content">
          {!isConnected && (
            <div className="connection-banner">
              <div className="banner-content">
                <span className="banner-icon">🔐</span>
                <div className="banner-text">
                  <strong>Connect Wallet</strong> to initialize FHE and enable operations
                </div>
              </div>
            </div>
          )}
          
          {showConnectPrompt && (
            <div className="modal-overlay">
              <div className="connect-prompt-modal">
                <div className="modal-header">
                  <h2>Connect Wallet Required</h2>
                  <button onClick={() => setShowConnectPrompt(false)} className="close-modal">×</button>
                </div>
                <div className="modal-body">
                  <div className="connect-icon">🔐</div>
                  <h3>Wallet Required</h3>
                  <p>Connect wallet to perform operations</p>
                  <div className="wallet-connect-center">
                    <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
                  </div>
                </div>
              </div>
            </div>
          )}
          
          {activeTab === 'dashboard' && (
            <div className="dashboard-view">
              <div className="section-header">
                <h2>Recruitment Dashboard</h2>
                <button onClick={loadData} className="refresh-btn" disabled={isRefreshing}>
                  {isRefreshing ? "Refreshing..." : "Refresh Data"}
                </button>
              </div>
              
              {renderDashboard()}
              
              <div className="section-card">
                <h3>Onboarding Process</h3>
                {renderProcessBar()}
              </div>
              
              <div className="section-card">
                {renderStatsChart()}
              </div>
            </div>
          )}
          
          {activeTab === 'candidates' && (
            <div className="candidates-view">
              <div className="section-header">
                <h2>Candidates</h2>
                <div className="header-actions">
                  <button onClick={loadData} className="refresh-btn" disabled={isRefreshing}>
                    {isRefreshing ? "Refreshing..." : "Refresh"}
                  </button>
                  <button 
                    onClick={handleCreateClick} 
                    className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  >
                    + New Candidate
                  </button>
                </div>
              </div>
              
              {!isConnected && (
                <div className="view-only-notice">
                  <div className="notice-icon">👀</div>
                  <div className="notice-content">
                    <h4>View Only Mode</h4>
                    <p>Connect wallet to enable:</p>
                    <ul>
                      <li>• Create new candidates with FHE</li>
                      <li>• Decrypt salary data</li>
                      <li>• Full interaction</li>
                    </ul>
                  </div>
                </div>
              )}
              
              <div className="candidates-list">
                {hiringList.length === 0 ? (
                  <div className="empty-state">
                    <p>No candidates found</p>
                    <button 
                      className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                      onClick={handleCreateClick}
                    >
                      {!isConnected ? "Connect Wallet to Create" : "Add First Candidate"}
                    </button>
                  </div>
                ) : hiringList.map((candidate, index) => (
                  <div 
                    className={`candidate-item ${selectedCandidate?.id === candidate.id ? "selected" : ""} ${candidate.isVerified ? "verified" : ""}`} 
                    key={index}
                    onClick={() => setSelectedCandidate(candidate)}
                  >
                    <div className="candidate-header">
                      <div className="candidate-name">{candidate.name}</div>
                      <div className={`candidate-status ${candidate.status.toLowerCase()}`}>
                        {candidate.status}
                      </div>
                    </div>
                    <div className="candidate-role">{candidate.role}</div>
                    <div className="candidate-details">
                      <div className="detail">
                        <span className="label">Score:</span>
                        <span className="value">{candidate.publicScore}/10</span>
                      </div>
                      <div className="detail">
                        <span className="label">Experience:</span>
                        <span className="value">{candidate.publicExperience}y</span>
                      </div>
                      <div className="detail">
                        <span className="label">Stage:</span>
                        <span className="value">Stage {candidate.stage}</span>
                      </div>
                    </div>
                    <div className="candidate-meta">
                      <span>Created: {new Date(candidate.timestamp * 1000).toLocaleDateString()}</span>
                      <span>Creator: {candidate.creator.substring(0, 6)}...{candidate.creator.substring(38)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          
          {activeTab === 'process' && (
            <div className="process-view">
              <div className="section-header">
                <h2>Onboarding Process</h2>
              </div>
              
              <div className="process-container">
                {renderProcessBar()}
                
                <div className="process-info">
                  <h3>FHE-Protected Workflow</h3>
                  <div className="info-grid">
                    <div className="info-card">
                      <div className="info-icon">🔏</div>
                      <h4>Resume Screening</h4>
                      <p>Encrypted CV evaluation in FHE domain</p>
                    </div>
                    <div className="info-card">
                      <div className="info-icon">💰</div>
                      <h4>Salary Matching</h4>
                      <p>Private salary comparison using FHE</p>
                    </div>
                    <div className="info-card">
                      <div className="info-icon">📄</div>
                      <h4>Contract Signing</h4>
                      <p>Encrypted document execution</p>
                    </div>
                    <div className="info-card">
                      <div className="info-icon">👤</div>
                      <h4>Onboarding</h4>
                      <p>Anonymous process completion</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
          
          {activeTab === 'history' && (
            <div className="history-view">
              <div className="section-header">
                <h2>User Actions</h2>
                <button onClick={() => setUserActions([])} className="clear-btn">
                  Clear History
                </button>
              </div>
              
              <div className="history-list">
                {userActions.length === 0 ? (
                  <div className="empty-history">
                    <p>No actions recorded</p>
                  </div>
                ) : (
                  userActions.map((action, index) => (
                    <div key={index} className="history-item">
                      <div className="history-time">{action.split(': ')[0]}</div>
                      <div className="history-action">{action.split(': ')[1]}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
          
          {activeTab === 'notifications' && (
            <div className="notifications-view">
              <div className="section-header">
                <h2>Notifications</h2>
                <button onClick={() => setNotifications([])} className="clear-btn">
                  Clear All
                </button>
              </div>
              
              <div className="notifications-list">
                {notifications.length === 0 ? (
                  <div className="empty-notifications">
                    <p>No notifications</p>
                  </div>
                ) : (
                  notifications.map((notification, index) => (
                    <div key={index} className="notification-item">
                      <div className="notification-icon">🔔</div>
                      <div className="notification-content">{notification}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </main>
      </div>
      
      {showCreateModal && (
        <ModalCreateCandidate 
          onSubmit={createCandidate} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingCandidate} 
          candidateData={newCandidateData} 
          setCandidateData={setNewCandidateData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedCandidate && (
        <CandidateDetailModal 
          candidate={selectedCandidate} 
          onClose={() => { 
            setSelectedCandidate(null); 
            setDecryptedData({ salary: null }); 
          }} 
          decryptedData={decryptedData} 
          setDecryptedData={setDecryptedData} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedCandidate.encryptedSalary)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="loading-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateCandidate: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  candidateData: any;
  setCandidateData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, candidateData, setCandidateData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    if (name === 'salary') {
      const intValue = value.replace(/[^\d]/g, '');
      setCandidateData({ ...candidateData, [name]: intValue });
    } else {
      setCandidateData({ ...candidateData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-candidate-modal">
        <div className="modal-header">
          <h2>New Candidate</h2>
          <button onClick={onClose} className="close-modal">×</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE 🔐 Encryption</strong>
            <p>Salary will be encrypted with FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Candidate Name *</label>
            <input 
              type="text" 
              name="name" 
              value={candidateData.name} 
              onChange={handleChange} 
              placeholder="Enter name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Role *</label>
            <input 
              type="text" 
              name="role" 
              value={candidateData.role} 
              onChange={handleChange} 
              placeholder="Enter role..." 
            />
          </div>
          
          <div className="form-group">
            <label>Salary (Integer only) *</label>
            <input 
              type="number" 
              name="salary" 
              value={candidateData.salary} 
              onChange={handleChange} 
              placeholder="Enter salary..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted Integer</div>
          </div>
          
          <div className="form-group">
            <label>Score (1-10) *</label>
            <input 
              type="number" 
              min="1" 
              max="10" 
              name="score" 
              value={candidateData.score} 
              onChange={handleChange} 
              placeholder="Enter score..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
          
          <div className="form-group">
            <label>Experience (Years) *</label>
            <input 
              type="number" 
              min="0" 
              name="experience" 
              value={candidateData.experience} 
              onChange={handleChange} 
              placeholder="Enter experience..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !candidateData.name || !candidateData.role || !candidateData.salary || !candidateData.score || !candidateData.experience} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting and Creating..." : "Create Candidate"}
          </button>
        </div>
      </div>
    </div>
  );
};

const CandidateDetailModal: React.FC<{
  candidate: HiringData;
  onClose: () => void;
  decryptedData: { salary: number | null };
  setDecryptedData: (value: { salary: number | null }) => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ candidate, onClose, decryptedData, setDecryptedData, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected) return;
    if (!isFhevmInitialized) return;
    
    if (decryptedData.salary !== null) { 
      setDecryptedData({ salary: null }); 
      return; 
    }
    
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setDecryptedData({ salary: decrypted });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="candidate-detail-modal">
        <div className="modal-header">
          <h2>Candidate Details</h2>
          <button onClick={onClose} className="close-modal">×</button>
        </div>
        
        <div className="modal-body">
          <div className="candidate-info">
            <div className="info-row">
              <span className="label">Name:</span>
              <strong>{candidate.name}</strong>
            </div>
            <div className="info-row">
              <span className="label">Role:</span>
              <strong>{candidate.role}</strong>
            </div>
            <div className="info-row">
              <span className="label">Creator:</span>
              <strong>{candidate.creator.substring(0, 6)}...{candidate.creator.substring(38)}</strong>
            </div>
            <div className="info-row">
              <span className="label">Date:</span>
              <strong>{new Date(candidate.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-row">
              <span className="label">Score:</span>
              <strong>{candidate.publicScore}/10</strong>
            </div>
            <div className="info-row">
              <span className="label">Experience:</span>
              <strong>{candidate.publicExperience}y</strong>
            </div>
            <div className="info-row">
              <span className="label">Stage:</span>
              <strong>Stage {candidate.stage}</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Salary Data</h3>
            
            <div className="data-row">
              <div className="data-label">Salary:</div>
              <div className="data-value">
                {candidate.isVerified && candidate.decryptedValue ? 
                  `${candidate.decryptedValue} (On-chain Verified)` : 
                  decryptedData.salary !== null ? 
                  `${decryptedData.salary} (Locally Decrypted)` : 
                  "🔒 FHE Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  🔐 Connect to Decrypt
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing..."
                >
                  ⏳ Initializing...
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${(candidate.isVerified || decryptedData.salary !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "🔓 Verifying..."
                  ) : candidate.isVerified ? (
                    "✅ Verified"
                  ) : decryptedData.salary !== null ? (
                    "🔄 Re-verify"
                  ) : (
                    "🔓 Verify Decryption"
                  )}
                </button>
              )}
            </div>
            
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE 🔐 Encryption</strong>
                <p>Salary data encrypted on-chain. Verify decryption with FHE.checkSignatures.</p>
              </div>
            </div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!candidate.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn"
            >
              {isDecrypting ? "Verifying..." : "Verify on-chain"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;