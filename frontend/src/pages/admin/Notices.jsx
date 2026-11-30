import React, { useState, useEffect } from 'react';
import Table from '../../components/common/Table';
import Button from '../../components/common/Button';
import Modal from '../../components/common/Modal';
import Input from '../../components/common/Input';
import Select from '../../components/common/Select';
import noticeService from '../../services/noticeService';
import notificationService from '../../services/notificationService';
import { Bell, Plus, Calendar, Trash2 } from 'lucide-react';
import { toast } from 'react-toastify';

const TARGET_AUDIENCE_OPTIONS = [
  'All Students & Teachers (Universal Broadcast)',
  'All 11th Students (All Branches)',
  'All 12th Students (All Branches)',
  'Tarabai Park - All Batches',
  'Tarabai Park - 11th PCM',
  'Tarabai Park - 11th PCB',
  'Tarabai Park - 11th PCMB',
  'Tarabai Park - 12th PCM',
  'Tarabai Park - 12th PCB',
  'Tarabai Park - 12th PCMB',
  'Mangalvar Peth - All Batches',
  'Mangalvar Peth - 11th PCM',
  'Mangalvar Peth - 11th PCB',
  'Mangalvar Peth - 11th PCMB',
  'Mangalvar Peth - 12th PCM',
  'Mangalvar Peth - 12th PCB',
  'Mangalvar Peth - 12th PCMB',
  'Mangalvar Peth - Morning - 11th PCM',
  'Mangalvar Peth - Morning - 11th PCB',
  'Mangalvar Peth - Morning - 11th PCMB',
  'Mangalvar Peth - Morning - 12th PCM',
  'Mangalvar Peth - Morning - 12th PCB',
  'Mangalvar Peth - Morning - 12th PCMB',
  'Mangalvar Peth - Afternoon - 11th PCM',
  'Mangalvar Peth - Afternoon - 11th PCB',
  'Mangalvar Peth - Afternoon - 11th PCMB',
  'Mangalvar Peth - Afternoon - 12th PCM',
  'Mangalvar Peth - Afternoon - 12th PCB',
  'Mangalvar Peth - Afternoon - 12th PCMB',
  'All Branches - 11th PCM',
  'All Branches - 11th PCB',
  'All Branches - 11th PCMB',
  'All Branches - 12th PCM',
  'All Branches - 12th PCB',
  'All Branches - 12th PCMB',
  'Teachers Only',
  'Parents & Guardians'
];

const parseTargetAudience = (audience) => {
  const aud = String(audience || '').toLowerCase();
  let branch = null;
  let batch = null;
  let standard = null;
  let target_batches = [];

  if (aud.includes('tarabai')) {
    branch = 'Tarabai Park';
  } else if (aud.includes('mangal')) {
    branch = 'Mangalvar Peth';
  }

  if (aud.includes('11th')) {
    standard = '11th';
  } else if (aud.includes('12th')) {
    standard = '12th';
  }

  if (aud.includes('11th pcmb')) {
    batch = '11th PCMB';
    target_batches = ['11th PCMB'];
  } else if (aud.includes('11th pcm')) {
    batch = '11th PCM';
    target_batches = ['11th PCM'];
  } else if (aud.includes('11th pcb')) {
    batch = '11th PCB';
    target_batches = ['11th PCB'];
  } else if (aud.includes('12th pcmb')) {
    batch = '12th PCMB';
    target_batches = ['12th PCMB'];
  } else if (aud.includes('12th pcm')) {
    batch = '12th PCM';
    target_batches = ['12th PCM'];
  } else if (aud.includes('12th pcb')) {
    batch = '12th PCB';
    target_batches = ['12th PCB'];
  } else if (standard === '11th') {
    target_batches = ['11th PCM', '11th PCB', '11th PCMB'];
  } else if (standard === '12th') {
    target_batches = ['12th PCM', '12th PCB', '12th PCMB'];
  }

  return { branch, batch, standard, target_batches };
};

export default function Notices() {
  const [notices, setNotices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [newNotice, setNewNotice] = useState({
    title: '',
    category: 'Examinations',
    priority: 'Normal',
    targetAudience: 'All Students & Teachers (Universal Broadcast)',
    content: ''
  });

  const fetchNotices = async () => {
    setLoading(true);
    try {
      const data = await noticeService.getAll();
      setNotices(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotices();
  }, []);

  const handleCreateNotice = async (e) => {
    e.preventDefault();
    const parsed = parseTargetAudience(newNotice.targetAudience);
    const created = await noticeService.create({
      ...newNotice,
      branch: parsed.branch,
      batch: parsed.batch,
      standard: parsed.standard,
      target_batches: parsed.target_batches
    });

    const isCancelled =
      String(newNotice.title || '').toLowerCase().includes('cancelled') ||
      String(newNotice.content || '').toLowerCase().includes('cancelled') ||
      String(newNotice.title || '').toLowerCase().includes('cancellation');

    notificationService.addNotification({
      id: `NTF-NOTICE-${created?.id || Date.now()}`,
      title: newNotice.title,
      details: newNotice.content,
      category: isCancelled ? 'Lecture Cancellation' : (newNotice.category || 'Academic'),
      priority: newNotice.priority || (isCancelled ? 'High' : 'Normal'),
      type: isCancelled ? 'lecture_cancelled' : 'notice',
      branch: parsed.branch || 'All Campuses',
      batch: parsed.batch || 'All Batches',
      standard: parsed.standard,
      targetAudience: newNotice.targetAudience,
      target_batches: parsed.target_batches,
      author: 'Academy Administration',
      cancellationReason: isCancelled ? (newNotice.content || 'Lecture Cancelled by Academy') : undefined
    });

    if (isCancelled && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sa_lecture_cancelled', {
        detail: {
          branch: parsed.branch,
          batch: parsed.batch,
          title: newNotice.title,
          details: newNotice.content
        }
      }));
    }

    toast.success('Notice published to student & parent portals!');
    setModalOpen(false);
    setNewNotice({
      title: '',
      category: 'Examinations',
      priority: 'Normal',
      targetAudience: 'All Students & Teachers (Universal Broadcast)',
      content: ''
    });
    fetchNotices();
  };

  const handleDelete = async (id) => {
    await noticeService.delete(id);
    toast.success('Notice removed');
    fetchNotices();
  };

  return (
    <div className="d-flex flex-column gap-4">
      <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-3">
        <div>
          <h3 className="brand-font fw-extrabold text-sa-charcoal m-0 fs-4">
            Notice Board & Announcements
          </h3>
          <span className="small text-sa-muted">
            Broadcast administrative circulars, schedule changes, and parent alerts
          </span>
        </div>

        <Button variant="primary" icon={Plus} onClick={() => setModalOpen(true)}>
          Post New Notice
        </Button>
      </div>

      <div className="sa-card p-4">
        <Table
          columns={[
            {
              key: 'title',
              title: 'Announcement',
              render: (val, row) => (
                <div>
                  <span className="fw-semibold text-sa-charcoal d-block">{val}</span>
                  <p className="text-sa-muted small mb-0 mt-1 line-clamp-2" style={{ fontSize: '0.8rem' }}>
                    {row.content}
                  </p>
                </div>
              )
            },
            {
              key: 'category',
              title: 'Category',
              render: (val) => <span className="badge bg-light text-dark border">{val}</span>
            },
            { key: 'targetAudience', title: 'Target Audience' },
            {
              key: 'priority',
              title: 'Priority',
              render: (val) => (
                <span className={val === 'High' ? 'badge-danger' : 'badge-active'}>
                  {val}
                </span>
              )
            },
            { key: 'publishedDate', title: 'Published Date' },
            {
              key: 'id',
              title: 'Action',
              align: 'end',
              render: (val) => (
                <button
                  type="button"
                  className="btn btn-sm btn-light border p-1 text-danger"
                  onClick={() => handleDelete(val)}
                  title="Delete Notice"
                >
                  <Trash2 size={15} />
                </button>
              )
            }
          ]}
          data={notices}
          loading={loading}
        />
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Publish Academy Notice">
        <form onSubmit={handleCreateNotice}>
          <Input
            label="Notice Headline / Title"
            name="title"
            value={newNotice.title}
            onChange={(e) => setNewNotice({ ...newNotice, title: e.target.value })}
            placeholder="e.g. Schedule for Preliminary Board Practical Exams"
            required
          />
          <div className="row g-2">
            <div className="col-6">
              <Select
                label="Category"
                name="category"
                value={newNotice.category}
                onChange={(e) => setNewNotice({ ...newNotice, category: e.target.value })}
                options={['Examinations', 'Academic', 'Fee Notice', 'Holiday', 'Study Materials']}
              />
            </div>
            <div className="col-6">
              <Select
                label="Priority Flag"
                name="priority"
                value={newNotice.priority}
                onChange={(e) => setNewNotice({ ...newNotice, priority: e.target.value })}
                options={['Normal', 'High']}
              />
            </div>
          </div>
          <Select
            label="Target Audience (Branches & Batches)"
            name="targetAudience"
            value={newNotice.targetAudience}
            onChange={(e) => setNewNotice({ ...newNotice, targetAudience: e.target.value })}
            options={TARGET_AUDIENCE_OPTIONS}
          />
          <div className="mb-3">
            <label className="form-label">Notice Circular Content</label>
            <textarea
              className="form-control"
              rows={4}
              placeholder="Provide complete circular details..."
              value={newNotice.content}
              onChange={(e) => setNewNotice({ ...newNotice, content: e.target.value })}
              required
            />
          </div>
          <div className="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
            <Button variant="light" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Publish Broadcast</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
